import { describe, expect, test } from "vitest";
import type { PickRow } from "@/lib/mock-pick";
import { evaluateTrade, PICK_VALUES, pickValue, type TradeOffer } from "@/lib/trades/trades";

// NYJ is the user's team, AAA is a CPU team. Pick 5 has already been used.
const userTeams = ["NYJ"];
const picks: PickRow[] = [
  { overall: 5, teamId: "AAA", prospectId: "p1" },
  { overall: 10, teamId: "NYJ", prospectId: null },
  { overall: 20, teamId: "AAA", prospectId: null },
  { overall: 33, teamId: "AAA", prospectId: null },
  { overall: 35, teamId: "NYJ", prospectId: null },
  { overall: 40, teamId: "NYJ", prospectId: null },
  { overall: 41, teamId: "NYJ", prospectId: null },
  { overall: 42, teamId: "NYJ", prospectId: null },
  { overall: 58, teamId: "NYJ", prospectId: null },
];

const offer = (userSends: number[], cpuSends: number[]): TradeOffer => ({
  userTeamId: "NYJ",
  cpuTeamId: "AAA",
  userSends,
  cpuSends,
});

describe("the value chart", () => {
  test("has a value for every pick from 1 to 101", () => {
    expect(PICK_VALUES).toHaveLength(101);
    expect(pickValue(1)).toBe(1000);
    expect(pickValue(101)).toBe(30);
    expect(() => pickValue(0)).toThrow();
    expect(() => pickValue(102)).toThrow();
  });

  test("is worth less with every later pick", () => {
    const rises = PICK_VALUES.flatMap((value, i) => (i > 0 && value >= PICK_VALUES[i - 1] ? [i + 1] : []));
    expect(rises).toEqual([]);
  });
});

describe("evaluateTrade", () => {
  test("accepts an offer that favors the CPU team, and reports both totals", () => {
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([35, 40], [20]))).toEqual({
      ok: true,
      accepted: true,
      cpuReceives: expect.closeTo(203.2),
      cpuGives: 182.1,
    });
  });

  test("declines a lowball offer", () => {
    expect(evaluateTrade(picks, userTeams, "TRADE_HAPPY", offer([42, 58], [20]))).toMatchObject({ accepted: false });
  });

  // 35 and 58 for 20 gives the CPU team about 96.2% of the value: above 95%, below 100%.
  test("a trade-happy team takes a slightly bad deal that the others decline", () => {
    const slightlyShort = offer([35, 58], [20]);
    expect(evaluateTrade(picks, userTeams, "TRADE_HAPPY", slightlyShort)).toMatchObject({ accepted: true });
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", slightlyShort)).toMatchObject({ accepted: false });
    expect(evaluateTrade(picks, userTeams, "NEEDS_DRIVEN", slightlyShort)).toMatchObject({ accepted: false });
  });

  test("lets the user move down with one pick when the CPU team sends two to move up", () => {
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([10], [20, 33]))).toMatchObject({ ok: true });
  });

  test.each([
    ["an empty side", offer([], [20]), "bad_size"],
    ["four picks on one side", offer([35, 40, 41, 42], [20]), "bad_size"],
    ["the same pick twice", offer([40, 40], [20]), "duplicate_pick"],
    ["a team that is not the user's", { ...offer([10], [20]), userTeamId: "BBB" }, "not_your_team"],
    ["a trade with the user's own team", { ...offer([10], [35]), cpuTeamId: "NYJ" }, "not_a_cpu_team"],
    ["a pick the user does not own", offer([33], [20]), "pick_unavailable"],
    ["a pick the CPU team does not own", offer([10], [40]), "pick_unavailable"],
    ["a pick that was already used", offer([10], [5]), "pick_unavailable"],
    ["moving up with one pick", offer([35], [33]), "needs_more_picks"],
    ["a CPU team moving up with one pick", offer([10], [20]), "needs_more_picks"],
    ["moving up with one pick for two", offer([35], [20, 33]), "needs_more_picks"],
  ])("rejects %s", (_name, badOffer, reason) => {
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", badOffer)).toEqual({ ok: false, reason });
  });
});
