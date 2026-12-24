import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { askClaude, CALLS_RESERVED_FOR_END, MAX_CALLS_PER_DAY, MAX_CALLS_PER_MOCK } from "@/lib/llm/client";

// No test calls the real API or a database. `vi.mock` swaps a module for a fake one, and is moved
// above the imports, so the fakes are made with `vi.hoisted` to exist that early.
const fake = vi.hoisted(() => ({
  send: vi.fn(),
  options: vi.fn(),
  count: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: { aiCall: { count: fake.count, create: fake.insert, update: fake.update } },
}));

vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const real = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    // The real error class, so the client's `instanceof` check works.
    static APIConnectionTimeoutError = real.default.APIConnectionTimeoutError;
    messages = { create: fake.send };
    constructor(options: unknown) {
      fake.options(options);
    }
  }
  return { default: FakeAnthropic };
});

// `extra` adds options such as `endOfDraft`; an ordinary call passes nothing.
const ask = (extra: { endOfDraft?: boolean } = {}) =>
  askClaude({
    mockId: "mock-1",
    purpose: "test",
    system: "system",
    prompt: "prompt",
    schema: z.object({ message: z.string().min(1).max(20) }),
    fallback: { message: "fallback" },
    ...extra,
  });

const reply = (text: string, stopReason = "end_turn") => ({
  stop_reason: stopReason,
  content: [{ type: "text", text }],
  usage: { input_tokens: 100, output_tokens: 20 },
});

// What was written to the AiCall row when the call ended.
const logged = () => fake.update.mock.calls[0][0].data;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.count.mockResolvedValue(0);
  fake.insert.mockResolvedValue({ id: "call-1" });
  fake.send.mockResolvedValue(reply('{"message":"Done."}'));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("askClaude", () => {
  test("returns a good reply and logs its tokens, with a 5 s limit and no retries", async () => {
    expect(await ask()).toEqual({ message: "Done." });
    expect(fake.options).toHaveBeenCalledWith({ timeout: 5000, maxRetries: 0 });
    expect(logged()).toMatchObject({ outcome: "OK", inputTokens: 100, outputTokens: 20 });
  });

  test("asks for 300 tokens at most unless the caller asks for more", async () => {
    await ask();
    expect(fake.send.mock.calls[0][0].max_tokens).toBe(300);

    fake.send.mockClear();
    await askClaude({
      mockId: "mock-1",
      purpose: "test",
      system: "system",
      prompt: "prompt",
      schema: z.object({ message: z.string() }),
      fallback: { message: "fallback" },
      maxTokens: 900,
    });
    expect(fake.send.mock.calls[0][0].max_tokens).toBe(900);
  });

  test("falls back on a timeout", async () => {
    const { default: Anthropic } = await vi.importActual<typeof import("@anthropic-ai/sdk")>("@anthropic-ai/sdk");
    fake.send.mockRejectedValue(new Anthropic.APIConnectionTimeoutError());
    expect(await ask()).toEqual({ message: "fallback" });
    expect(logged().outcome).toBe("TIMEOUT");
  });

  test("falls back on any other API error", async () => {
    fake.send.mockRejectedValue(new Error("overloaded"));
    expect(await ask()).toEqual({ message: "fallback" });
    expect(logged().outcome).toBe("ERROR");
  });

  test("falls back on a refusal", async () => {
    fake.send.mockResolvedValue(reply("", "refusal"));
    expect(await ask()).toEqual({ message: "fallback" });
    expect(logged().outcome).toBe("REFUSAL");
  });

  test.each([
    ["is not JSON", reply("Done.")],
    ["has the wrong shape", reply('{"text":"Done."}')],
    ["is too long", reply(`{"message":"${"a".repeat(21)}"}`)],
    ["was cut off", reply('{"message":"Done."}', "max_tokens")],
  ])("falls back when the reply %s", async (_name, response) => {
    fake.send.mockResolvedValue(response);
    expect(await ask()).toEqual({ message: "fallback" });
    expect(logged().outcome).toBe("INVALID");
  });

  test.each([
    ["mock", [MAX_CALLS_PER_MOCK, 0]],
    ["day", [0, MAX_CALLS_PER_DAY]],
  ])("does not call once the %s cap is reached", async (_name, [forMock, forDay]) => {
    fake.count.mockResolvedValueOnce(forMock).mockResolvedValueOnce(forDay);
    expect(await ask()).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();
    expect(fake.insert).not.toHaveBeenCalled();
  });

  test("keeps the last calls of a mock for the end of the draft", async () => {
    const used = MAX_CALLS_PER_MOCK - CALLS_RESERVED_FOR_END;

    // An ordinary call is turned away when only the reserved calls are left.
    fake.count.mockResolvedValueOnce(used).mockResolvedValueOnce(0);
    expect(await ask()).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();

    // The same count lets a call from the results page through.
    fake.count.mockResolvedValueOnce(used).mockResolvedValueOnce(0);
    expect(await ask({ endOfDraft: true })).toEqual({ message: "Done." });
    expect(fake.send).toHaveBeenCalledTimes(1);
  });

  test("an end-of-draft call is also turned away once the whole mock cap is used", async () => {
    fake.count.mockResolvedValueOnce(MAX_CALLS_PER_MOCK).mockResolvedValueOnce(0);
    expect(await ask({ endOfDraft: true })).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();
  });

  test("the reserve does not apply to the daily cap", async () => {
    fake.count.mockResolvedValueOnce(0).mockResolvedValueOnce(MAX_CALLS_PER_DAY);
    expect(await ask({ endOfDraft: true })).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();
  });

  test("does not call or log without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await ask()).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();
    expect(fake.insert).not.toHaveBeenCalled();
  });

  test("does not call when the cap cannot be checked", async () => {
    fake.count.mockRejectedValue(new Error("database down"));
    expect(await ask()).toEqual({ message: "fallback" });
    expect(fake.send).not.toHaveBeenCalled();
  });

  test("keeps the reply when the log cannot be finished", async () => {
    fake.update.mockRejectedValue(new Error("database down"));
    expect(await ask()).toEqual({ message: "Done." });
  });
});
