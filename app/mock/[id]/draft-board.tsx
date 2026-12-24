"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ApiError } from "@/lib/api/errors";
import CpuOffers from "./cpu-offers";
import RoundCommentary, { type RoundNoteView } from "./round-commentary";
import TradeDialog from "./trade-dialog";

// One row per slot, as GET /api/mocks/:id returns it. `prospectId` is null until the pick is made.
export type BoardPick = { overall: number; round: number; teamId: string; prospectId: string | null };
// A pick that is not on the board but can be traded (D54, D55): a 2027 pick in a round this mock does not
// draft, or a 2028 or 2029 pick. The board keeps who owns it. There is no `prospectId`: nobody is ever
// picked there in this mock. `originalTeamId` is the team a future pick started with (null for 2027 picks).
export type OffBoardPick = { overall: number; round: number; teamId: string; originalTeamId: string | null };
// `prospects` includes hidden players (`active` false) so their picks still show a name (D43).
export type BoardProspect = {
  id: string;
  name: string;
  position: string;
  school: string;
  boardRank: number;
  active: boolean;
};
// What POST /pick sends back: the user's pick followed by the CPU picks saved with it (D42).
type NewPick = { overall: number; prospectId: string };

// Fills the picks that just came back into the rows the board already has.
export function mergePicks(rows: BoardPick[], newPicks: NewPick[]): BoardPick[] {
  // Pick number -> player, so each row is looked up directly instead of searching `newPicks` every time.
  const filled = new Map(newPicks.map((pick) => [pick.overall, pick.prospectId]));
  // `map` builds a NEW array (React redraws only when it receives one). `{ ...row, prospectId }` copies
  // a row with that one field replaced; rows that were not just picked are returned as they are.
  return rows.map((row) => {
    const prospectId = filled.get(row.overall);
    return prospectId === undefined ? row : { ...row, prospectId };
  });
}

// Marked "use client" because it holds state and reacts to clicks, which only the browser can do.
// Its props come from app/mock/[id]/page.tsx, a server component.
export default function DraftBoard({
  mockId,
  userTeams,
  initialPicks,
  initialOffBoard,
  prospects,
  rounds,
  initialRoundNotes,
}: {
  mockId: string;
  userTeams: string[];
  initialPicks: BoardPick[];
  initialOffBoard: OffBoardPick[];
  prospects: BoardProspect[];
  rounds: number; // how many rounds this mock drafts, 1 to 3
  initialRoundNotes: RoundNoteView[]; // the notes already saved for this mock (D63)
}) {
  // The only draft state (D41). `initialPicks` is read once, on the first render; after that this board
  // owns `picks` and updates it from the server's answers.
  const router = useRouter();
  const [picks, setPicks] = useState(initialPicks);
  // Separate from `picks` on purpose: "the pick on the clock" is the first board row with no player,
  // and an off-board row has none, so mixing them in would put round 4 on the clock.
  const [offBoard, setOffBoard] = useState(initialOffBoard);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Everything below is worked out from `picks` on every render, so it can never disagree with it.
  // The pick on the clock: the first row with no player yet. `find` gives undefined when there is none.
  const onClock = picks.find((pick) => pick.prospectId === null);
  // Checked before anything that reads `onClock`, because finished means there is no such row.
  const finished = onClock === undefined;
  const yourTurn = onClock !== undefined && userTeams.includes(onClock.teamId);
  const taken = new Set(picks.flatMap((pick) => (pick.prospectId === null ? [] : [pick.prospectId])));
  // `prospects` arrives sorted best-ranked first, and filter keeps that order.
  const available = prospects.filter((prospect) => prospect.active && !taken.has(prospect.id));
  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));

  // A trade (yours or a CPU offer) changes who owns picks on and off the board, so both lists are replaced.
  function replaceAll(nextPicks: BoardPick[], nextOffBoard: OffBoardPick[]) {
    setPicks(nextPicks);
    setOffBoard(nextOffBoard);
  }

  // After a failed pick the board may be out of date (409), so it replaces its picks with the server's.
  async function reload() {
    try {
      const response = await fetch(`/api/mocks/${mockId}`);
      if (!response.ok) return;
      const body = (await response.json()) as { picks: BoardPick[]; offBoardPicks: OffBoardPick[] };
      setPicks(body.picks);
      setOffBoard(body.offBoardPicks);
      if (body.picks.every((pick) => pick.prospectId !== null)) router.refresh();
    } catch {
      // Still offline: the error message already on screen is the useful one.
    }
  }

  async function makePick(prospectId: string) {
    // The button only exists on the user's turn, but this also tells TypeScript `onClock` is defined below.
    if (!onClock) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/mocks/${mockId}/pick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overall: onClock.overall, prospectId }),
      });
      if (response.ok) {
        const body = (await response.json()) as { picks: NewPick[] };
        // The updater form gets the latest picks, not the ones from when this click happened.
        setPicks((current) => mergePicks(current, body.picks));
        // Finished: ask the server to render the page again, now with grades. The board keeps its state.
        if (mergePicks(picks, body.picks).every((pick) => pick.prospectId !== null)) router.refresh();
      } else {
        const failure = (await response.json()) as ApiError;
        setError(failure.error.message);
        await reload();
      }
    } catch {
      // fetch throws when the network is down, and .json() throws on a body that is not JSON.
      setError("could not reach the server, please try again");
    }
    setSubmitting(false);
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section>
        <h2 className="mb-2 font-semibold">Picks</h2>
        <ol className="max-h-[70vh] overflow-y-auto text-sm">
          {picks.map((pick) => {
            const prospect = pick.prospectId === null ? undefined : prospectById.get(pick.prospectId);
            return (
              <li key={pick.overall} className={pick.overall === onClock?.overall ? "font-bold" : ""}>
                {pick.overall}. {pick.teamId}:{" "}
                {/* The id is the fallback for a player added after this page was loaded. */}
                {pick.prospectId === null ? "-" : prospect ? `${prospect.name} (${prospect.position})` : pick.prospectId}
              </li>
            );
          })}
        </ol>
        <RoundCommentary mockId={mockId} picks={picks} rounds={rounds} initial={initialRoundNotes} />
      </section>

      <section>
        {finished ? (
          <p className="font-semibold">Draft complete.</p>
        ) : yourTurn ? (
          <>
            <h2 className="mb-2 font-semibold">
              You are on the clock: pick {onClock.overall} ({onClock.teamId})
            </h2>
            <CpuOffers
              mockId={mockId}
              picks={picks}
              offBoard={offBoard}
              onClock={onClock}
              onTraded={replaceAll}
              onStale={reload}
            />
            <div className="mb-2">
              {/* A trade replaces every row, because picks change owner as well as player. */}
              <TradeDialog
                mockId={mockId}
                picks={picks}
                offBoard={offBoard}
                userTeams={userTeams}
                onClock={onClock}
                onTraded={replaceAll}
                onStale={reload}
              />
            </div>
            <ul className="max-h-[70vh] overflow-y-auto text-sm">
              {available.map((prospect) => (
                <li key={prospect.id} className="flex items-center justify-between gap-2 py-0.5">
                  <span>
                    {prospect.boardRank}. {prospect.name}, {prospect.position}, {prospect.school}
                  </span>
                  <button
                    type="button"
                    onClick={() => makePick(prospect.id)}
                    disabled={submitting}
                    className="rounded border px-2 py-0.5 disabled:opacity-40"
                  >
                    Pick
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          // D42 saves the user's pick and the CPU picks together, so a CPU team should never be on the clock.
          <p>
            {onClock.teamId} is on the clock but is not one of your teams. The draft should not stop here, so reload
            the page.
          </p>
        )}

        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
