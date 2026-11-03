import type { ErrorCode } from "@/lib/api/errors";

// The fields of a MockPick that the rules need. `getMock` returns rows with this shape, and
// TypeScript only checks that the fields exist (structural typing), so they can be passed as they are.
export type PickRow = { overall: number; teamId: string; prospectId: string | null };

// What the browser sends: the pick it believes is on the clock, and the player it wants (D40).
export type PickInput = { overall: number; prospectId: string };

export type PickRejection = "wrong_turn" | "not_your_team" | "prospect_taken";

// A discriminated union again: `ok` decides whether `reason` exists.
export type CheckPickResult = { ok: true } | { ok: false; reason: PickRejection };

// The rules for a user's pick (D40). Pure: it reads the saved picks and decides, nothing is written.
// This is the early, readable check. The race between two simultaneous requests is closed later,
// by the conditional write in `makePick`, because two requests can both pass this check.
export function checkPick(picks: PickRow[], userTeams: string[], input: PickInput): CheckPickResult {
  // The current pick is the lowest overall with no prospect yet (D38). `filter` makes a new
  // array, so sorting it does not reorder the caller's list.
  const current = picks.filter((pick) => pick.prospectId === null).sort((a, b) => a.overall - b.overall)[0];

  // Checked first: a stale request (double click, an old tab, a finished draft) is the most
  // useful thing to tell the browser. With no current pick the draft is over.
  if (!current || current.overall !== input.overall) return { ok: false, reason: "wrong_turn" };
  if (!userTeams.includes(current.teamId)) return { ok: false, reason: "not_your_team" };
  if (picks.some((pick) => pick.prospectId === input.prospectId)) return { ok: false, reason: "prospect_taken" };

  return { ok: true };
}

// What the route answers when `checkPick` rejects a pick. All three are 409 CONFLICT: the body is
// well formed (not a 400), but it conflicts with the draft's current state (D40). The message tells
// the browser what to do next. With no login yet, "not your team" is a rule of the mock, not a
// permission, so it is not a 403 (revisit when auth arrives in Week 2).
export function rejectionToError(reason: PickRejection): { status: number; code: ErrorCode; message: string } {
  // No `default` branch: the return type promises a value for every reason, so if a new reason is
  // added to `PickRejection` and not handled here, the compiler reports an error.
  switch (reason) {
    case "wrong_turn":
      return { status: 409, code: "CONFLICT", message: "that pick is no longer on the clock, reload the board" };
    case "not_your_team":
      return { status: 409, code: "CONFLICT", message: "the team on the clock is not yours, advance the draft first" };
    case "prospect_taken":
      return { status: 409, code: "CONFLICT", message: "that player was already drafted, choose another" };
  }
}
