import { describe, expect, test } from "vitest";
import type { PickRow } from "@/lib/mock-pick";
import { evaluateTrade, isKnownPick, PICK_VALUES, pickValue, type TradeOffer } from "@/lib/trades/trades";

// NYJ is the user's team, AAA is a CPU team. Pick 5 has already been used. 1001 and 1002 are 2028
// round 1 picks and 1033 is a 2028 round 2 pick (futures are numbered from 1001, see future-picks.ts).
const userTeams = ["NYJ"];
const picks: PickRow[] = [
  { overall: 1001, teamId: "AAA", prospectId: null },
  { overall: 1002, teamId: "NYJ", prospectId: null },
  { overall: 1033, teamId: "NYJ", prospectId: null },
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
  test("has a value for every pick from 1 to 257", () => {
    expect(PICK_VALUES).toHaveLength(257);
    expect(pickValue(1)).toBe(1000);
    expect(pickValue(101)).toBe(30);
    expect(pickValue(102)).toBe(29.3);
    expect(pickValue(180)).toBe(5.1);
    expect(pickValue(256)).toBe(0.9);
    expect(pickValue(257)).toBe(0.9);
    expect(() => pickValue(0)).toThrow();
    expect(() => pickValue(258)).toThrow();
  });

  test("is never worth more with a later pick", () => {
    const rises = PICK_VALUES.flatMap((value, i) => (i > 0 && value > PICK_VALUES[i - 1] ? [i + 1] : []));
    expect(rises).toEqual([]);
  });

  // The chart is rounded to one decimal, so from about pick 190 neighbors tie. Before that every pick is worth less.
  test("is worth strictly less with every later pick through 189", () => {
    const ties = PICK_VALUES.slice(0, 189).flatMap((value, i) => (i > 0 && value >= PICK_VALUES[i - 1] ? [i + 1] : []));
    expect(ties).toEqual([]);
  });
});

describe("future picks", () => {
  test("a round's picks are worth the middle of that round on the chart, times 0.9 for 2028", () => {
    // Round 1 is picks 1 to 32; the middle two are pick 16 (213.7) and pick 17 (205.3).
    expect(pickValue(1001)).toBeCloseTo(0.9 * 209.5, 6);
    expect(pickValue(1032)).toBe(pickValue(1001));
    expect(pickValue(1033)).toBeLessThan(pickValue(1032));
  });

  test("a 2029 pick is worth 0.9 times the same 2028 pick", () => {
    expect(pickValue(2001)).toBeCloseTo(0.9 * pickValue(1001), 6);
    expect(pickValue(2224)).toBeCloseTo(0.9 * pickValue(1224), 6);
  });

  test("a 2028 round 1 pick lands between 2027 picks 19 and 20", () => {
    expect(pickValue(1001)).toBeLessThan(pickValue(19));
    expect(pickValue(1001)).toBeGreaterThan(pickValue(20));
  });

  test("isKnownPick accepts 1 to 257 and the future numbers, nothing else", () => {
    for (const overall of [1, 257, 1001, 1224, 2001, 2224]) expect(isKnownPick(overall)).toBe(true);
    for (const overall of [0, 258, 1000, 1225, 2225, 3001, 1.5]) expect(isKnownPick(overall)).toBe(false);
  });

  test("pickValue throws for a number that is no pick", () => {
    expect(() => pickValue(1225)).toThrow();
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

  test("can trade a future pick for two picks that add up to its value", () => {
    // 35 and 40 are worth 203.2; the 2028 round 1 pick is worth about 188.6.
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([35, 40], [1001]))).toMatchObject({
      ok: true,
      accepted: true,
    });
  });

  // The moving-up rule goes by value. By pick number, 20 would look like the best pick here.
  test("whoever gets the most valuable pick is the one moving up, even if its number is large", () => {
    // The CPU team gets the 2028 round 1 pick (188.6, better than pick 20 at 182.1) and sends two picks.
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([1002], [20, 33]))).toMatchObject({ ok: true });
    // The same pick for a single pick from the CPU team: it would be moving up with one pick.
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([1002], [33]))).toEqual({
      ok: false,
      reason: "needs_more_picks",
    });
  });

  test("equal best values mean nobody is moving up, so one pick each is fine", () => {
    expect(evaluateTrade(picks, userTeams, "BEST_AVAILABLE", offer([1002], [1001]))).toMatchObject({
      ok: true,
      accepted: true,
    });
  });

  test.each([
    ["an empty side", offer([], [20]), "bad_size"],
    ["a future pick the CPU team does not own", offer([35, 40], [1002]), "pick_unavailable"],
    ["six picks on one side", offer([35, 40, 41, 42, 58, 59], [20]), "bad_size"],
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
