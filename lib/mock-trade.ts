import { z } from "zod";
import type { ErrorCode } from "@/lib/api/errors";
import type { PickRow } from "@/lib/mock-pick";
import { isKnownPick, MAX_PICKS_PER_SIDE, type TradeOffer, type TradeRejection } from "@/lib/trades/trades";

// A pick is one of the 257 picks of 2027 or one of the future numbers (D54, D55). `refine` adds a
// check of our own after the built-in ones: it passes when the function returns true.
const side = z
  .array(z.int("picks must be whole numbers").refine(isKnownPick, "no such pick"))
  .min(1, "each side needs at least 1 pick")
  .max(MAX_PICKS_PER_SIDE, `each side can send at most ${MAX_PICKS_PER_SIDE} picks`);

// What the browser sends (D46). `overall` is the pick it believes is on the clock, so a stale page
// gets a 409, the same way as with a pick (D40).
export const tradeSchema = z.object({
  overall: z.int("overall must be a whole number").min(1, "overall must be 1 or more"),
  userTeamId: z.string("userTeamId must be text").min(1, "userTeamId can not be empty"),
  cpuTeamId: z.string("cpuTeamId must be text").min(1, "cpuTeamId can not be empty"),
  userSends: side,
  cpuSends: side,
});

export type TradeBody = z.infer<typeof tradeSchema>;

// What the browser sends to accept a CPU offer (D49). The picks are the ones it was shown, so an
// offer that has changed since is refused instead of accepted unseen.
export const acceptOfferSchema = tradeSchema.pick({ overall: true, cpuTeamId: true, cpuSends: true });

export type AcceptOfferBody = z.infer<typeof acceptOfferSchema>;

// The server's own offer that matches what was accepted, or undefined. Only the server's copy is
// used afterwards, so nothing from the browser decides which picks move.
export function findOffer<T extends TradeOffer>(offers: T[], body: AcceptOfferBody): T | undefined {
  const key = (overalls: number[]) => [...overalls].sort((a, b) => a - b).join(",");
  return offers.find((offer) => offer.cpuTeamId === body.cpuTeamId && key(offer.cpuSends) === key(body.cpuSends));
}

// The board after an accepted trade: the traded rows change owner, everything else is returned as it is.
// `<T extends ...>` is a generic: whatever extra fields the rows have (such as `round`) are kept. It only
// needs a pick number and an owner, so board rows and off-board rows both fit (D54).
export function applyTrade<T extends { overall: number; teamId: string }>(picks: T[], offer: TradeOffer): T[] {
  return picks.map((pick) => {
    if (offer.userSends.includes(pick.overall)) return { ...pick, teamId: offer.cpuTeamId };
    if (offer.cpuSends.includes(pick.overall)) return { ...pick, teamId: offer.userTeamId };
    return pick;
  });
}

// Every pick a trade can use: the board's rows plus the off-board ones (rounds the mock does not
// draft, D54). Off-board picks are never used, so they count as unused (`prospectId: null`) for the
// trade rules. Only trades read this list: "who is on the clock" must keep looking at the board
// alone, or the first off-board pick would look like the next pick to make.
export function tradePool(board: PickRow[], offBoard: { overall: number; teamId: string }[]): PickRow[] {
  return [...board, ...offBoard.map(({ overall, teamId }) => ({ overall, teamId, prospectId: null }))];
}

type TradeError ={ status: number; code: ErrorCode; message: string; field?: string };

// An offer that breaks a rule is 400. One that no longer matches the board is 409. A legal offer
// the CPU team turns down is not an error at all, so it is not in this list.
export function tradeRejectionToError(reason: TradeRejection): TradeError {
  switch (reason) {
    case "bad_size":
      return { status: 400, code: "BAD_BODY", message: `each side needs 1 to ${MAX_PICKS_PER_SIDE} picks` };
    case "duplicate_pick":
      return { status: 400, code: "BAD_BODY", message: "a pick can only appear once in an offer" };
    case "needs_more_picks":
      return { status: 400, code: "BAD_BODY", message: "whoever gets the best pick has to send at least 2 picks" };
    case "not_your_team":
      return { status: 400, code: "BAD_BODY", message: "that is not one of your teams", field: "userTeamId" };
    case "not_a_cpu_team":
      return { status: 400, code: "BAD_BODY", message: "you can not trade with your own team", field: "cpuTeamId" };
    case "pick_unavailable":
      return { status: 409, code: "CONFLICT", message: "one of those picks is no longer available, reload the board" };
  }
}
