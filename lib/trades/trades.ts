import type { Persona } from "@/generated/prisma/enums";
import type { PickRow } from "@/lib/mock-pick";
import { FUTURE_DISCOUNT, futureInfo, ROUND_ENDS } from "@/lib/trades/future-picks";

// "2022 Rich Hill Draft Value Chart", picks 1 to 257, typed from the chart image Jose supplied
// (D45, extended to pick 256 in D54). The image stops at 256, so 257 repeats 0.9. Index 0 is pick 1.
export const PICK_VALUES: readonly number[] = [
  1000, 717, 514.1, 469.4, 428.5, 391.2, 357.2, 326.1, 297.7, 271.8, // 1-10
  261.1, 250.9, 241, 231.6, 222.5, 213.7, 205.3, 197.3, 189.5, 182.1, // 11-20
  174.9, 168.1, 161.5, 155.1, 149, 143.2, 137.6, 132.2, 127, 122, // 21-30
  117.2, 112.6, 110.5, 108.4, 106.4, 104.4, 102.4, 100.5, 98.6, 96.8, // 31-40
  94.9, 93.2, 91.4, 89.7, 88, 86.4, 84.8, 83.2, 81.6, 80.1, // 41-50
  78.6, 77.1, 75.7, 74.2, 72.8, 71.5, 70.1, 68.8, 67.5, 66.3, // 51-60
  65, 63.8, 62.6, 61.4, 60.3, 59.2, 58, 57, 55.9, 54.8, // 61-70
  53.8, 52.8, 51.8, 50.8, 49.9, 49, 48, 47.1, 46.3, 45.4, // 71-80
  44.5, 43.7, 42.9, 42.1, 41.3, 40.5, 39.8, 39, 38.3, 37.6, // 81-90
  36.9, 36.2, 35.5, 34.8, 34.2, 33.5, 32.8, 32.1, 31.3, 30.6, // 91-100
  30, 29.3, 28.6, 28, 27.4, 26.8, 26.2, 25.6, 25, 24.5, // 101-110
  23.9, 23.4, 22.9, 22.4, 21.9, 21.4, 20.9, 20.4, 20, 19.5, // 111-120
  19.1, 18.7, 18.3, 17.9, 17.5, 17.1, 16.7, 16.3, 16, 15.6, // 121-130
  15.3, 14.9, 14.6, 14.3, 13.9, 13.6, 13.3, 13, 12.7, 12.5, // 131-140
  12.2, 11.9, 11.6, 11.4, 11.1, 10.9, 10.6, 10.4, 10.2, 10, // 141-150
  9.7, 9.5, 9.3, 9.1, 8.9, 8.7, 8.5, 8.3, 8.1, 7.9, // 151-160
  7.8, 7.6, 7.4, 7.3, 7.1, 6.9, 6.8, 6.6, 6.5, 6.3, // 161-170
  6.2, 6.1, 5.9, 5.8, 5.7, 5.5, 5.4, 5.3, 5.2, 5.1, // 171-180
  5, 4.8, 4.7, 4.6, 4.5, 4.4, 4.3, 4.2, 4.1, 4, // 181-190
  4, 3.9, 3.8, 3.7, 3.6, 3.5, 3.5, 3.4, 3.3, 3.2, // 191-200
  3.2, 3.1, 3, 3, 2.9, 2.8, 2.8, 2.7, 2.6, 2.6, // 201-210
  2.5, 2.5, 2.4, 2.4, 2.3, 2.3, 2.2, 2.2, 2.1, 2.1, // 211-220
  2, 2, 1.9, 1.9, 1.8, 1.8, 1.8, 1.7, 1.7, 1.6, // 221-230
  1.6, 1.6, 1.5, 1.5, 1.5, 1.4, 1.4, 1.4, 1.3, 1.3, // 231-240
  1.3, 1.3, 1.2, 1.2, 1.2, 1.1, 1.1, 1.1, 1.1, 1, // 241-250
  1, 1, 1, 1, 0.9, 0.9, 0.9, // 251-257
];

// How many picks the player board is ranked over. Grades and CPU reach (D47, D49) read a player's
// worth off the first 101 chart values, so a longer chart must not change them (D54).
export const RANKED_PICKS = 101;

// The share of the value it gives up that a CPU team must get back. `Record<Persona, number>`
// means the compiler reports an error if a persona is added and has no tolerance.
export const TOLERANCE: Record<Persona, number> = {
  BEST_AVAILABLE: 1,
  NEEDS_DRIVEN: 1,
  TRADE_HAPPY: 0.95,
};

export const MAX_PICKS_PER_SIDE = 5;

// A trade is between one of the user's teams and one CPU team. Picks are named by overall number.
export type TradeOffer = {
  userTeamId: string;
  cpuTeamId: string;
  userSends: number[];
  cpuSends: number[];
};

export type TradeRejection =
  | "bad_size" // a side has no picks, or more than the maximum
  | "duplicate_pick"
  | "not_your_team"
  | "not_a_cpu_team"
  | "pick_unavailable" // no such pick, already used, or owned by another team
  | "needs_more_picks"; // the side moving up offers only one pick

export type TradeResult =
  | { ok: false; reason: TradeRejection }
  | { ok: true; accepted: boolean; cpuReceives: number; cpuGives: number };

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// A future pick has no slot yet, so it is worth the middle pick of its round (D55). Computed once,
// when the file loads: `ROUND_ENDS` gives each round's first and last pick on the chart.
const ROUND_MEDIANS = ROUND_ENDS.map((end, i) => median(PICK_VALUES.slice(i === 0 ? 0 : ROUND_ENDS[i - 1], end)));

// Is this a pick that exists: one of the 257 picks of 2027, or a pick of a future year?
export function isKnownPick(overall: number): boolean {
  return futureInfo(overall) !== null || (Number.isInteger(overall) && overall >= 1 && overall <= PICK_VALUES.length);
}

export function pickValue(overall: number): number {
  const future = futureInfo(overall);
  if (future) return ROUND_MEDIANS[future.round - 1] * FUTURE_DISCOUNT[future.year];
  const value = PICK_VALUES[overall - 1];
  if (value === undefined) throw new Error(`no trade value for pick ${overall}`);
  return value;
}

function totalValue(overalls: number[]): number {
  return overalls.reduce((sum, overall) => sum + pickValue(overall), 0);
}

// True if `teamId` holds every one of these picks and none of them has been used.
function canSend(picks: PickRow[], teamId: string, overalls: number[]): boolean {
  return overalls.every((overall) =>
    picks.some((pick) => pick.overall === overall && pick.teamId === teamId && pick.prospectId === null),
  );
}

// Pure: reads the saved picks and judges the offer, nothing is written. `cpuPersona` is the
// persona of `offer.cpuTeamId`.
export function evaluateTrade(
  picks: PickRow[],
  userTeams: string[],
  cpuPersona: Persona,
  offer: TradeOffer,
): TradeResult {
  const { userTeamId, cpuTeamId, userSends, cpuSends } = offer;

  const sizes = [userSends.length, cpuSends.length];
  if (sizes.some((size) => size < 1 || size > MAX_PICKS_PER_SIDE)) return { ok: false, reason: "bad_size" };

  // Without this, sending the same pick twice would count its value twice.
  const all = [...userSends, ...cpuSends];
  if (new Set(all).size !== all.length) return { ok: false, reason: "duplicate_pick" };

  if (!userTeams.includes(userTeamId)) return { ok: false, reason: "not_your_team" };
  if (userTeams.includes(cpuTeamId)) return { ok: false, reason: "not_a_cpu_team" };

  if (!canSend(picks, userTeamId, userSends) || !canSend(picks, cpuTeamId, cpuSends)) {
    return { ok: false, reason: "pick_unavailable" };
  }

  // Whoever receives the single most valuable pick is moving up, and has to send at least two picks for
  // it. Judged by value and not by pick number: a 2028 round 1 has a large number but is worth more
  // than most of 2027's round 2. Equal best values mean nobody is moving up, so no extra pick is asked.
  const bestValue = (overalls: number[]) => Math.max(...overalls.map(pickValue));
  const userGetsBest = bestValue(cpuSends) > bestValue(userSends);
  const cpuGetsBest = bestValue(userSends) > bestValue(cpuSends);
  const sentToMoveUp = userGetsBest ? userSends : cpuGetsBest ? cpuSends : null;
  if (sentToMoveUp && sentToMoveUp.length < 2) return { ok: false, reason: "needs_more_picks" };

  const cpuReceives = totalValue(userSends);
  const cpuGives = totalValue(cpuSends);
  // The tiny margin stops floating-point rounding from declining an offer that is exactly at the line.
  const accepted = cpuReceives + 1e-9 >= TOLERANCE[cpuPersona] * cpuGives;

  return { ok: true, accepted, cpuReceives, cpuGives };
}
