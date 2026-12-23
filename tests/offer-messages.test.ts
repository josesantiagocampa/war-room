import { beforeEach, describe, expect, test, vi } from "vitest";
import type { PickTeam } from "@/lib/draft/pick";
import { offerMessages } from "@/lib/llm/offer-messages";
import type { CpuOffer } from "@/lib/trades/offers";

// The model is faked: no test calls the real API (see llm-client.test.ts for how `vi.hoisted` works).
const fake = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/lib/llm/client", () => ({ askClaude: fake.ask }));

const offer = (cpuTeamId: string): CpuOffer => ({
  userTeamId: "NYJ",
  cpuTeamId,
  userSends: [5],
  cpuSends: [10, 20],
  cpuReceives: 428.5,
  cpuGives: 453.9,
});

const teams: Record<string, PickTeam> = {
  AAA: { persona: "TRADE_HAPPY", needs: [] },
  BBB: { persona: "BEST_AVAILABLE", needs: [] },
};

beforeEach(() => {
  fake.ask.mockReset();
});

describe("what the model is told about the picks (D55)", () => {
  test("names a future pick by its year and round, with no pick number", async () => {
    fake.ask.mockResolvedValue({ messages: [] });
    await offerMessages("mock-1", [{ ...offer("AAA"), cpuSends: [10, 1001] }], teams);

    const { prompt } = fake.ask.mock.calls[0][0];
    expect(prompt).toContain("pick 10 (value 271.8)");
    expect(prompt).toMatch(/2028 round 1 pick \(value 188\.[56]\)/);
    expect(prompt).not.toContain("1001");
  });
});

describe("offerMessages", () => {
  test("matches messages to offers by team id, in the offers' order", async () => {
    fake.ask.mockResolvedValue({
      messages: [
        { teamId: "BBB", message: "from BBB" },
        { teamId: "AAA", message: "from AAA" },
      ],
    });
    const result = await offerMessages("mock-1", [offer("AAA"), offer("BBB")], teams);

    expect(result).toEqual([
      { ...offer("AAA"), message: "from AAA" },
      { ...offer("BBB"), message: "from BBB" },
    ]);
    expect(fake.ask).toHaveBeenCalledTimes(1);
  });

  test("uses a fixed line for a team the model skipped, and ignores teams that are not calling", async () => {
    fake.ask.mockResolvedValue({ messages: [{ teamId: "ZZZ", message: "not calling" }] });
    const result = await offerMessages("mock-1", [offer("AAA")], teams);

    expect(result.map((o) => o.message)).toEqual(["We want to move up to pick 5."]);
  });

  test("does not call the model when there are no offers", async () => {
    expect(await offerMessages("mock-1", [], teams)).toEqual([]);
    expect(fake.ask).not.toHaveBeenCalled();
  });
});
