import { beforeEach, describe, expect, test, vi } from "vitest";
import { tradeReply, type TradeFacts } from "@/lib/llm/trade-reply";

// The model is faked: no test calls the real API (see llm-client.test.ts for how `vi.hoisted` works).
const fake = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/lib/llm/client", () => ({ askClaude: fake.ask }));

// [42, 58] (162.0) for pick 20 (182.1): a declined offer.
const facts = (changes: Partial<TradeFacts> = {}): TradeFacts => ({
  mockId: "mock-1",
  persona: "BEST_AVAILABLE",
  accepted: false,
  userTeamId: "NYJ",
  cpuTeamId: "AAA",
  userSends: [42, 58],
  cpuSends: [20],
  cpuReceives: 162,
  cpuGives: 182.1,
  ...changes,
});

// What `tradeReply` handed to the model: the system text, the prompt and the fixed fallback line.
const sent = () => fake.ask.mock.calls[0][0] as { system: string; prompt: string; fallback: { message: string } };

beforeEach(() => {
  fake.ask.mockReset();
  fake.ask.mockResolvedValue({ message: "model words" });
});

describe("tradeReply", () => {
  test("returns what the model wrote", async () => {
    expect(await tradeReply(facts())).toBe("model words");
  });

  test("a declined offer with a counter tells the model which pick to ask for", async () => {
    await tradeReply(facts({ counterPick: 70 }));
    expect(sent().prompt).toContain("Your counter: you would accept if they also add pick 70 (value 54.8).");
    expect(sent().system).toContain("Tell them you would accept if they also add the pick named under 'Your counter'");
  });

  test("names a future pick by its year and round, never by its number", async () => {
    await tradeReply(facts({ counterPick: 2129 }));
    expect(sent().prompt).toContain("2029 round 5 pick");
    expect(sent().prompt).not.toContain("2129");
    expect(sent().fallback.message).toBe("We could do it if you add 2029 round 5 pick.");
  });

  test("if the model cannot be used, the fixed line still names the pick", async () => {
    await tradeReply(facts({ counterPick: 70 }));
    expect(sent().fallback.message).toBe("We could do it if you add pick 70.");
  });

  test("a declined offer with no counter keeps the old wording", async () => {
    await tradeReply(facts());
    expect(sent().prompt).not.toContain("Your counter");
    expect(sent().system).toContain("Do not change the decision or offer anything else.");
    expect(sent().fallback.message).toBe("Not enough for us. We'll pass.");
  });

  test("earlier offers are put in the prompt, with a line allowing the model to mention them", async () => {
    await tradeReply(facts({ history: [{ accepted: false, cpuReceives: 82, cpuGives: 100 }] }));
    expect(sent().prompt).toContain("Earlier offers from you in this mock, oldest first: declined (you offered 82%");
    expect(sent().system).toContain("You may refer to the earlier offers once");
  });

  test("with no earlier offers the prompt and system text do not mention any", async () => {
    await tradeReply(facts({ history: [] }));
    expect(sent().prompt).not.toContain("Earlier offers");
    expect(sent().system).not.toContain("earlier offers");
  });

  test("memory does not change the decision line or the fallback", async () => {
    const history = [{ accepted: false, cpuReceives: 82, cpuGives: 100 }];
    await tradeReply(facts({ history }));
    expect(sent().prompt).toContain("Your decision: DECLINE.");
    expect(sent().fallback.message).toBe("Not enough for us. We'll pass.");
  });

  test("an accepted offer with a history still says ACCEPT", async () => {
    await tradeReply(facts({ accepted: true, history: [{ accepted: false, cpuReceives: 60, cpuGives: 100 }] }));
    expect(sent().prompt).toContain("Your decision: ACCEPT.");
    expect(sent().fallback.message).toBe("We have a deal.");
  });

  test("an accepted offer never mentions a counter, even if one is passed in", async () => {
    await tradeReply(facts({ accepted: true, counterPick: 70 }));
    expect(sent().prompt).not.toContain("Your counter");
    expect(sent().prompt).toContain("Your decision: ACCEPT.");
    expect(sent().fallback.message).toBe("We have a deal.");
  });
});
