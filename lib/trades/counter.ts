import type { Persona } from "@/generated/prisma/enums";
import type { PickRow } from "@/lib/mock-pick";
import { MAX_OVERPAY } from "@/lib/trades/offers";
import { evaluateTrade, MAX_PICKS_PER_SIDE, pickValue, type TradeOffer } from "@/lib/trades/trades";

// The CPU team's answer to an offer it declined (D56): the same offer with one more pick from the user.
export type Counter = {
  extraPick: number;
  offer: TradeOffer; // the original offer with `extraPick` added to `userSends`
  cpuReceives: number;
  cpuGives: number;
};

// Pure, and with no randomness: the same board and offer always give the same counter.
// `picks` is the trade pool (board and off-board picks, see `tradePool`). Returns null when there is
// nothing to ask for: the offer is already accepted or not legal, the user's side is full, or no pick
// of the user's makes the deal work without overpaying.
export function counterOffer(
  picks: PickRow[],
  userTeams: string[],
  cpuPersona: Persona,
  offer: TradeOffer,
): Counter | null {
  // Only a legal offer that was declined gets a counter. Checking here keeps this function safe to
  // call on any offer, whatever the caller already knew.
  const original = evaluateTrade(picks, userTeams, cpuPersona, offer);
  if (!original.ok || original.accepted) return null;
  if (offer.userSends.length >= MAX_PICKS_PER_SIDE) return null;

  // The user's unused picks that are not in the offer yet, cheapest first. Ties go to the lower pick
  // number, so two equal picks are always tried in the same order.
  const candidates = picks
    .filter((pick) => pick.teamId === offer.userTeamId && pick.prospectId === null)
    .map((pick) => pick.overall)
    .filter((overall) => !offer.userSends.includes(overall))
    .sort((a, b) => pickValue(a) - pickValue(b) || a - b);

  for (const extraPick of candidates) {
    const countered = { ...offer, userSends: [...offer.userSends, extraPick] };
    // The same judge as for a real offer, so a counter is never one the server would then refuse. This
    // also catches a pick that breaks the "most valuable pick needs 2 picks" rule.
    const result = evaluateTrade(picks, userTeams, cpuPersona, countered);
    if (!result.ok || !result.accepted) continue;
    // A pick far bigger than the gap would be a rip-off, so the CPU asks for nothing instead (same cap as D49).
    // The tiny margin stops floating-point rounding from dropping a counter exactly on the limit.
    if (result.cpuReceives > MAX_OVERPAY * result.cpuGives + 1e-9) continue;
    return { extraPick, offer: countered, cpuReceives: result.cpuReceives, cpuGives: result.cpuGives };
  }
  return null;
}
