// Picks in future drafts (D55). A pick is named by one whole number everywhere (trades store them in
// an `Int[]`), so a future pick gets a made-up number that cannot clash with the 2027 picks 1 to 257:
// 2028 picks are 1001 to 1224 and 2029 picks are 2001 to 2224. This file has no imports on purpose:
// the seed script, the server and the browser all read it.

// The last pick of each round in the 2027 order (round 1 ends at 32, round 7 at 257). Compensatory
// picks make the rounds uneven, so the seed and the value chart both read the rounds from here.
export const ROUND_ENDS = [32, 64, 100, 137, 180, 221, 257];

export const FUTURE_YEARS = [2028, 2029] as const;
export type FutureYear = (typeof FUTURE_YEARS)[number];

// A pick next year is worth less than the same pick now. The factor is one year's discount per year
// away: 0.9, then 0.9 x 0.9 (D55). `Record<FutureYear, number>` makes the compiler insist every year has one.
export const FUTURE_DISCOUNT: Record<FutureYear, number> = { 2028: 0.9, 2029: 0.81 };

// Every team holds one pick per round of each year, so a round has 32 numbers, and a year has 7 x 32.
const TEAMS = 32;
const ROUNDS = 7;
const YEAR_STEP = 1000;

// `teamIndex` is 0 to 31: where the ORIGINAL owner's id falls in the alphabetical list of team ids.
// The seed works that out; nothing else needs it, because a pick's value never depends on the team.
export function futureNumber(year: FutureYear, round: number, teamIndex: number): number {
  return (year - 2027) * YEAR_STEP + (round - 1) * TEAMS + teamIndex + 1;
}

// What a pick number stands for, or null if it is one of the 2027 picks (or no pick at all).
export function futureInfo(overall: number): { year: FutureYear; round: number } | null {
  const year = FUTURE_YEARS.find((y) => y === 2027 + Math.floor(overall / YEAR_STEP));
  const offset = overall % YEAR_STEP; // 1 to 224 inside a year
  if (year === undefined || !Number.isInteger(overall) || offset < 1 || offset > ROUNDS * TEAMS) return null;
  return { year, round: Math.floor((offset - 1) / TEAMS) + 1 };
}

// How a pick is written in the screens and in the prompts to the model.
export function pickName(overall: number): string {
  const future = futureInfo(overall);
  return future ? `${future.year} round ${future.round} pick` : `pick ${overall}`;
}
