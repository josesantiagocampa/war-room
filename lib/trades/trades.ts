import type { Persona } from "@/generated/prisma/enums";
import type { PickRow } from "@/lib/mock-pick";

// "2022 Rich Hill Draft Value Chart", picks 1 to 101, typed from the chart image Jose supplied
// (D45). Index 0 is pick 1.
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
  30, // 101
];

// The share of the value it gives up that a CPU team must get back. `Record<Persona, number>`
// means the compiler reports an error if a persona is added and has no tolerance.
export const TOLERANCE: Record<Persona, number> = {
  BEST_AVAILABLE: 1,
  NEEDS_DRIVEN: 1,
  TRADE_HAPPY: 0.95,
};

export const MAX_PICKS_PER_SIDE = 3;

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

export function pickValue(overall: number): number {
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

  // Whoever receives the best (lowest) pick is moving up, and has to send at least two picks for it.
  const userMovesUp = Math.min(...cpuSends) < Math.min(...userSends);
  const sentToMoveUp = userMovesUp ? userSends : cpuSends;
  if (sentToMoveUp.length < 2) return { ok: false, reason: "needs_more_picks" };

  const cpuReceives = totalValue(userSends);
  const cpuGives = totalValue(cpuSends);
  // The tiny margin stops floating-point rounding from declining an offer that is exactly at the line.
  const accepted = cpuReceives + 1e-9 >= TOLERANCE[cpuPersona] * cpuGives;

  return { ok: true, accepted, cpuReceives, cpuGives };
}
