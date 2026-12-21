import type { Persona, Position } from "@/generated/prisma/enums";

// Only the fields scoring reads. Any object with these fields fits, so a full Prisma
// Prospect or Team can be passed in as-is (TypeScript checks the shape, not the name).
// `active` false means hidden from the board: never chosen, but still counted once drafted (D43).
export type Candidate = { id: string; boardRank: number; position: Position; active: boolean };
export type PickTeam = { persona: Persona; needs: Position[] };

export type PickSettings = {
  temperature: number; // 0 (pure chalk) to 1 (most chaos), chosen per mock
  noiseScale: number; // the biggest noise a temperature of 1 can add to a score
  needMultiplier: Record<Persona, number>; // Record forces one entry per persona
  qbWithoutNeedMultiplier: number;
  capSlope: number;
  capOffset: number;
};

// Starting guesses from D36, to be tuned after running it. TRADE_HAPPY sits between the
// other two until trades exist (D32); teams.csv keeps their real persona.
export const DEFAULT_PICK_SETTINGS: PickSettings = {
  temperature: 0.5,
  noiseScale: 0.1,
  needMultiplier: { BEST_AVAILABLE: 1.1, NEEDS_DRIVEN: 1.5, TRADE_HAPPY: 1.3 },
  qbWithoutNeedMultiplier: 0.5,
  capSlope: 2.5,
  capOffset: 1,
};

// A multiplier d on 1 / boardRank makes rank r act like rank r / d.
function positionMultiplier(prospect: Candidate, team: PickTeam, settings: PickSettings): number {
  if (team.needs.includes(prospect.position)) return settings.needMultiplier[team.persona];
  if (prospect.position === "QB") return settings.qbWithoutNeedMultiplier;
  return 1;
}

// `noise` is one rng() draw in [0, 1) for this prospect. Passing the number in, rather
// than the generator, keeps this a pure function that tests can call directly.
export function scoreProspect(
  prospect: Candidate,
  team: PickTeam,
  noise: number,
  settings: PickSettings,
): number {
  const base = (1 / prospect.boardRank) * positionMultiplier(prospect, team, settings);
  return base + settings.temperature * settings.noiseScale * noise;
}

// The latest overall pick this prospect should last until (QBs are exempt, see D36).
export function deadlinePick(boardRank: number, settings: PickSettings): number {
  return Math.ceil(settings.capSlope * boardRank + settings.capOffset);
}

// The comparison function .sort() wants: negative puts `a` first, positive puts `b` first.
export function compare(a: Candidate, b: Candidate): number {
  return a.boardRank - b.boardRank;
}

// <T extends Candidate> means "any type that has at least those fields", and the function
// returns that same type, so a Prospect goes in and a full Prospect comes out.
export function choosePick<T extends Candidate>(
  pool: T[],
  team: PickTeam,
  overall: number,
  rng: () => number,
  settings: PickSettings = DEFAULT_PICK_SETTINGS,
): T {
  // An empty pool means the caller has a bug (a draft ran out of prospects), so fail loudly.
  if (pool.length === 0) throw new Error("choosePick needs at least one available prospect");

  // filter() returns a new array, so sorting it does not touch the caller's pool.
  const overdue = pool.filter(
    (candidate) =>
      candidate.position !== "QB" && overall >= deadlinePick(candidate.boardRank, settings),
  );
  if (overdue.length > 0) return overdue.sort(compare)[0];

  // sort() changes the array it is called on, so sort a copy. Scoring in boardRank order
  // gives each prospect the same rng() draw every time, whatever order the pool arrives in.
  const ranked = [...pool].sort(compare);
  let best = ranked[0];
  let bestScore = -Infinity;
  for (const prospect of ranked) {
    const score = scoreProspect(prospect, team, rng(), settings);
    // Strict > keeps the better-ranked prospect if two scores tie exactly.
    if (score > bestScore) {
      best = prospect;
      bestScore = score;
    }
  }
  return best;
}
