import { describe, expect, test } from "vitest";
import type { PickRow } from "@/lib/mock-pick";
import { counterOffer } from "@/lib/trades/counter";
import type { TradeOffer } from "@/lib/trades/trades";

// NYJ is the user's team and AAA is the CPU team. Nobody has used any pick unless a test says so.
const userTeams = ["NYJ"];

const pool = (nyj: number[], aaa: number[] = [20], used: number[] = []): PickRow[] => [
  ...nyj.map((overall) => ({ overall, teamId: "NYJ", prospectId: used.includes(overall) ? "p1" : null })),
  ...aaa.map((overall) => ({ overall, teamId: "AAA", prospectId: null })),
];

const offer = (userSends: number[], cpuSends: number[]): TradeOffer => ({
  userTeamId: "NYJ",
  cpuTeamId: "AAA",
  userSends,
  cpuSends,
});

// The chart: pick 20 is 182.1; picks 42, 58, 70 are 93.2, 68.8, 54.8. So [42, 58] for [20] is 162.0 for 182.1,
// which is declined and 20.1 short.
const declined = offer([42, 58], [20]);
const nyj = [35, 40, 41, 42, 58, 59, 70];

describe("counterOffer", () => {
  test("asks for the cheapest pick that makes the deal work", () => {
    const counter = counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", declined);
    expect(counter?.extraPick).toBe(70);
    expect(counter?.offer.userSends).toEqual([42, 58, 70]);
    expect(counter?.offer.cpuSends).toEqual([20]);
    expect(counter?.cpuReceives).toBeCloseTo(216.8);
    expect(counter?.cpuGives).toBeCloseTo(182.1);
  });

  test("never asks for a pick that has already been used", () => {
    expect(counterOffer(pool(nyj, [20], [70]), userTeams, "BEST_AVAILABLE", declined)?.extraPick).toBe(59);
  });

  test("skips a pick that is already in the offer", () => {
    // Pick 70 is in the offer, so the next cheapest pick that is not in it is 59.
    const counter = counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", offer([42, 70], [20]));
    expect(counter?.extraPick).toBe(59);
  });

  test("can ask for a future pick when it is the cheapest one that works", () => {
    // [58, 70] for pick 29 is 123.6 for 127, 3.4 short. A 2029 round 5 pick (number 2129) is worth about 6.6.
    const counter = counterOffer(pool([58, 59, 70, 2129], [29]), userTeams, "BEST_AVAILABLE", offer([58, 70], [29]));
    expect(counter?.extraPick).toBe(2129);
  });

  test("asks for nothing when your side already has five picks", () => {
    // Five picks worth 379.2 for pick 5 (428.5): declined, and pick 35 is still unused, but the side is full.
    const five = offer([41, 42, 58, 59, 70], [5]);
    expect(counterOffer(pool([...five.userSends, 35], [5]), userTeams, "BEST_AVAILABLE", five)).toBeNull();
  });

  test("asks for nothing when the only pick that works would be a big overpay", () => {
    // [59, 70] for pick 20 is 122.3 for 182.1. Pick 10 (271.8) would clear it, but 394.1 is over 150% of 182.1.
    expect(counterOffer(pool([59, 70, 10]), userTeams, "BEST_AVAILABLE", offer([59, 70], [20]))).toBeNull();
  });

  test("asks for nothing when the CPU team would already accept", () => {
    expect(counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", offer([35, 40], [20]))).toBeNull();
  });

  test.each([
    ["an offer that breaks a rule", offer([35], [20])],
    ["a pick the user does not own", offer([42, 99], [20])],
  ])("asks for nothing for %s", (_name, bad) => {
    expect(counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", bad)).toBeNull();
  });

  test("follows the persona: a trade-happy team already accepts an offer a normal team counters", () => {
    // [35, 58] for pick 20 is 175.2 for 182.1, which is 96.2%: above the 95% a trade-happy team needs, below 100%.
    const close = offer([35, 58], [20]);
    expect(counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", close)?.extraPick).toBe(70);
    expect(counterOffer(pool(nyj), userTeams, "TRADE_HAPPY", close)).toBeNull();
  });

  test("gives the same counter every time, whatever order the picks are listed in", () => {
    const forward = counterOffer(pool(nyj), userTeams, "BEST_AVAILABLE", declined);
    const backward = counterOffer(pool([...nyj].reverse()), userTeams, "BEST_AVAILABLE", declined);
    expect(backward).toEqual(forward);
  });
});
