import { remainingNeeds } from "@/lib/draft/advance";
import type { Candidate, PickTeam } from "@/lib/draft/pick";
import type { PickRow } from "@/lib/mock-pick";
import { futureInfo } from "@/lib/trades/future-picks";
import { MAX_PICKS_PER_SIDE, pickValue, RANKED_PICKS, type TradeOffer } from "@/lib/trades/trades";

// Which CPU teams call while the user is on the clock, and what they offer (D49). Pure and with no
// randomness: the same board always gives the same offers.

export const REACH_SHARE = 0.8; // how much of a pick's value a player needs to be worth taking there
export const MAX_OVERPAY = 1.5; // a package worth more than this times your pick is not offered
export const MAX_OFFERS = 3;

// The same shape as an offer the user makes: here `userSends` is always just the pick on the clock.
export type CpuOffer = TradeOffer & { cpuReceives: number; cpuGives: number };

// Is the player ranked `rank` worth taking at pick `overall`? Ranks past the first 101 never are.
export function withinReach(rank: number, overall: number): boolean {
  return rank <= RANKED_PICKS && pickValue(rank) >= REACH_SHARE * pickValue(overall);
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

// The lowest-value package of 2 up to `MAX_PICKS_PER_SIDE` picks that is worth at least your pick and at
// most `MAX_OVERPAY` times it, or null. With `anchors`, a package must also contain at least one of those
// picks. Smaller packages are tried first and the first one found wins a tie, so the answer never depends
// on anything but the picks given.
//
// A team can hold about 25 picks now (D55), and listing every subset of 25 is over 33 million. This builds
// only the groups of each size, one pick at a time, and gives up on a group as soon as it is over the limit.
function cheapestPackage(
  picks: number[],
  price: number,
  anchors?: Set<number>,
): { sends: number[]; value: number } | null {
  // The tiny margins stop floating-point rounding from dropping a package exactly on a limit.
  const floor = price - 1e-9;
  const cap = MAX_OVERPAY * price + 1e-9;
  let cheapest: { sends: number[]; value: number } | null = null;

  for (let size = 2; size <= MAX_PICKS_PER_SIDE; size++) {
    const chosen: number[] = [];
    // Adds picks from position `start` onward, which is why each group is built once and in order.
    const walk = (start: number, value: number) => {
      if (value > cap) return; // every pick has a value above 0, so adding more can only make it worse
      if (chosen.length === size) {
        if (value < floor) return;
        if (anchors && !chosen.some((overall) => anchors.has(overall))) return;
        if (!cheapest || value < cheapest.value) cheapest = { sends: [...chosen], value };
        return;
      }
      for (let i = start; i < picks.length; i++) {
        chosen.push(picks[i]);
        walk(i + 1, value + pickValue(picks[i]));
        chosen.pop();
      }
    };
    walk(0, 0);
  }
  return cheapest;
}

// `offBoard` holds the picks that are not on the board (D54, D55): later 2027 rounds and future years.
// They only top a package up: a team is asked for its board picks first, then the later 2027 rounds, then
// the futures, and never offers a package made of off-board picks alone.
export function cpuOffers(
  picks: PickRow[],
  offBoard: { overall: number; teamId: string }[],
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
    // Off-board picks all come after the board, so they are "later" too. A team needs a board pick to
    // anchor the package, and two picks in all. Sorted, so the same board always gives the same offers.
    const heldOffBoard = offBoard
      .filter((p) => p.teamId === teamId)
      .map((p) => p.overall)
      .sort((a, b) => a - b);
    const lateRounds = heldOffBoard.filter((overall) => futureInfo(overall) === null);
    const futures = heldOffBoard.filter((overall) => futureInfo(overall) !== null);
    if (later.length < 1 || later.length + heldOffBoard.length < 2) return [];

    const needs = remainingNeeds(team.needs, own.map((p) => p.prospectId), prospects);
    const rank = targetRank(needs, available, current.overall, later[0]);
    if (rank === null) return [];

    // Tier 1: board picks only. Tier 2, only if tier 1 finds nothing: add the later 2027 rounds. Tier 3,
    // only if tier 2 finds nothing: add the futures. Tiers 2 and 3 need at least one board pick in the package.
    const anchors = new Set(later);
    const found =
      cheapestPackage(later, price) ??
      cheapestPackage([...later, ...lateRounds], price, anchors) ??
      cheapestPackage([...later, ...lateRounds, ...futures], price, anchors);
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
