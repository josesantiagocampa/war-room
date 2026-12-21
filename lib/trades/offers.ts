import { remainingNeeds } from "@/lib/draft/advance";
import type { Candidate, PickTeam } from "@/lib/draft/pick";
import type { PickRow } from "@/lib/mock-pick";
import { MAX_PICKS_PER_SIDE, PICK_VALUES, pickValue, type TradeOffer } from "@/lib/trades/trades";

// Which CPU teams call while the user is on the clock, and what they offer (D49). Pure and with no
// randomness: the same board always gives the same offers.

export const REACH_SHARE = 0.8; // how much of a pick's value a player needs to be worth taking there
export const MAX_OVERPAY = 1.5; // a package worth more than this times your pick is not offered
export const MAX_OFFERS = 3;

// The same shape as an offer the user makes: here `userSends` is always just the pick on the clock.
export type CpuOffer = TradeOffer & { cpuReceives: number; cpuGives: number };

// Is the player ranked `rank` worth taking at pick `overall`? Ranks past the chart never are.
export function withinReach(rank: number, overall: number): boolean {
  return rank <= PICK_VALUES.length && pickValue(rank) >= REACH_SHARE * pickValue(overall);
}

// The board rank of the best player this team would move up for, or null if it would rather wait.
// `available` must be sorted best-ranked first.
function targetRank(
  needs: PickTeam["needs"],
  available: Candidate[],
  current: number,
  nextPick: number,
): number | null {
  const targets = needs.flatMap((position) => {
    // `[best, ...others]` splits the list into its first item and the rest.
    const [best, ...others] = available.filter((prospect) => prospect.position === position);
    if (!best || !withinReach(best.boardRank, current) || best.boardRank >= nextPick) return [];
    // Someone else at the position who should still be there, and is worth taking then.
    const canWait = others.some((p) => p.boardRank >= nextPick && withinReach(p.boardRank, nextPick));
    return canWait ? [] : [best.boardRank];
  });
  return targets.length > 0 ? Math.min(...targets) : null;
}

// Every group of 2 up to `MAX_PICKS_PER_SIDE` picks, smaller groups first.
function packages(picks: number[]): number[][] {
  let groups: number[][] = [[]];
  for (const pick of picks) groups = [...groups, ...groups.map((group) => [...group, pick])];
  return groups
    .filter((group) => group.length >= 2 && group.length <= MAX_PICKS_PER_SIDE)
    .sort((a, b) => a.length - b.length);
}

// The lowest-value package worth at least your pick and at most `MAX_OVERPAY` times it, or null.
function cheapestPackage(later: number[], price: number): { sends: number[]; value: number } | null {
  let cheapest: { sends: number[]; value: number } | null = null;
  for (const sends of packages(later)) {
    const value = sends.reduce((sum, overall) => sum + pickValue(overall), 0);
    // The tiny margins stop floating-point rounding from dropping a package exactly on a limit.
    if (value + 1e-9 < price || value > MAX_OVERPAY * price + 1e-9) continue;
    if (!cheapest || value < cheapest.value) cheapest = { sends, value };
  }
  return cheapest;
}

export function cpuOffers(
  picks: PickRow[],
  userTeams: string[],
  teams: Record<string, PickTeam>,
  prospects: Candidate[],
): CpuOffer[] {
  const ordered = [...picks].sort((a, b) => a.overall - b.overall);
  const current = ordered.find((pick) => pick.prospectId === null);
  if (!current || !userTeams.includes(current.teamId)) return [];

  const taken = new Set(ordered.map((pick) => pick.prospectId));
  // `prospects` also holds hidden players, for `remainingNeeds` below; nobody moves up for one.
  const available = prospects.filter((p) => p.active && !taken.has(p.id)).sort((a, b) => a.boardRank - b.boardRank);
  const price = pickValue(current.overall);

  const callers = Object.entries(teams).flatMap(([teamId, team]) => {
    if (userTeams.includes(teamId)) return [];

    const own = ordered.filter((pick) => pick.teamId === teamId);
    // Unused picks after the one on the clock, earliest first.
    const later = own.filter((p) => p.prospectId === null && p.overall > current.overall).map((p) => p.overall);
    if (later.length < 2) return [];

    const needs = remainingNeeds(team.needs, own.map((p) => p.prospectId), prospects);
    const rank = targetRank(needs, available, current.overall, later[0]);
    if (rank === null) return [];

    const found = cheapestPackage(later, price);
    if (!found) return [];

    const offer: CpuOffer = {
      userTeamId: current.teamId,
      cpuTeamId: teamId,
      userSends: [current.overall],
      cpuSends: found.sends,
      cpuReceives: price,
      cpuGives: found.value,
    };
    return [{ rank, offer }];
  });

  // Best-ranked target first, then the bigger offer, then team id, so ties never depend on row order.
  return callers
    .sort(
      (a, b) =>
        a.rank - b.rank || b.offer.cpuGives - a.offer.cpuGives || a.offer.cpuTeamId.localeCompare(b.offer.cpuTeamId),
    )
    .slice(0, MAX_OFFERS)
    .map((caller) => caller.offer);
}
