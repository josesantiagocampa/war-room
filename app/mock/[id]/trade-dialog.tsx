"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ApiError } from "@/lib/api/errors";
import { futureInfo, pickName } from "@/lib/trades/future-picks";
import { MAX_PICKS_PER_SIDE, pickValue } from "@/lib/trades/trades";
import type { BoardPick, OffBoardPick } from "./draft-board";

// The one extra pick a CPU team asks for after declining, and your side of the offer with it added (D56).
type Counter = { extraPick: number; userSends: number[] };

// What POST /trades sends back for a legal offer. `counter` is null when the offer was accepted or no pick would do.
type TradeAnswer = {
  accepted: boolean;
  gmMessage: string;
  counter: Counter | null;
  picks: BoardPick[];
  offBoardPicks: OffBoardPick[];
};

// What the dialog needs to list a pick. Both kinds of row have the first three fields, so one list holds
// both. The `?` makes `originalTeamId` optional: board rows do not have it at all.
type Tradable = { overall: number; round: number; teamId: string; originalTeamId?: string | null };

// How a pick reads in the list: "Pick 140 (round 5)" in 2027, "2028 round 3 (from DAL)" for a future pick.
// "from" is left out when the team still holds its own pick.
function pickLabel(pick: Tradable): string {
  const future = futureInfo(pick.overall);
  if (!future) return `Pick ${pick.overall} (round ${pick.round})`;
  const from = pick.originalTeamId && pick.originalTeamId !== pick.teamId ? ` (from ${pick.originalTeamId})` : "";
  return `${future.year} round ${future.round}${from}`;
}

const total = (overalls: number[]) => overalls.reduce((sum, overall) => sum + pickValue(overall), 0);

export default function TradeDialog({
  mockId,
  picks,
  offBoard,
  userTeams,
  onClock,
  onTraded,
  onStale,
}: {
  mockId: string;
  picks: BoardPick[];
  offBoard: OffBoardPick[];
  userTeams: string[];
  onClock: BoardPick;
  onTraded: (picks: BoardPick[], offBoard: OffBoardPick[]) => void;
  onStale: () => Promise<void>;
}) {
  // Only what you have chosen is state. The pick lists and totals are worked out from it on each render.
  const [userTeamId, setUserTeamId] = useState(onClock.teamId);
  const [cpuTeamId, setCpuTeamId] = useState("");
  const [userSends, setUserSends] = useState<number[]>([]);
  const [cpuSends, setCpuSends] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // `text` is the verdict or an error; `quote` is the CPU GM's reply; `counter` is what the CPU would accept
  // instead. One state, so all three clear together whenever you change the offer.
  const [message, setMessage] = useState<{ text: string; quote?: string; counter?: Counter } | null>(null);

  // Board picks nobody has used yet, then the off-board ones (never used), in pick order.
  const unused: Tradable[] = [...picks.filter((pick) => pick.prospectId === null), ...offBoard].sort(
    (a, b) => a.overall - b.overall,
  );
  const cpuTeams = [...new Set(unused.map((pick) => pick.teamId))].filter((id) => !userTeams.includes(id)).sort();
  const picksOf = (teamId: string) => unused.filter((pick) => pick.teamId === teamId);

  function reset() {
    setUserTeamId(onClock.teamId);
    setCpuTeamId("");
    setUserSends([]);
    setCpuSends([]);
    setMessage(null);
  }

  // `sends` replaces the ticked picks on your side. "Accept counter" uses it: it sends the countered offer
  // right away, without waiting for the new state to be drawn.
  async function send(sends: number[] = userSends) {
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/mocks/${mockId}/trades`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overall: onClock.overall, userTeamId, cpuTeamId, userSends: sends, cpuSends }),
      });
      if (response.ok) {
        const answer = (await response.json()) as TradeAnswer;
        if (answer.accepted) {
          onTraded(answer.picks, answer.offBoardPicks);
          // The traded picks changed hands, so the ticked boxes no longer mean anything.
          setUserSends([]);
          setCpuSends([]);
          setMessage({ text: `${cpuTeamId} accepted the trade.`, quote: answer.gmMessage });
        } else {
          setMessage({
            text: `${cpuTeamId} declined the offer.`,
            quote: answer.gmMessage,
            counter: answer.counter ?? undefined,
          });
        }
      } else {
        const failure = (await response.json()) as ApiError;
        setMessage({ text: failure.error.message });
        if (response.status === 409) await onStale();
      }
    } catch {
      setMessage({ text: "could not reach the server, please try again" });
    }
    setSubmitting(false);
  }

  // The counter's pick as the list shows it ("Pick 70 (round 3)"). It is one of your unused picks, so it is
  // found in `unused`; `pickName` is only a fallback if the list changed under it.
  const counter = message?.counter;
  const counterRow = counter && unused.find((pick) => pick.overall === counter.extraPick);
  const counterLabel = counter && (counterRow ? pickLabel(counterRow) : pickName(counter.extraPick));

  // Ticks the extra pick and sends the countered offer. It goes through the same endpoint as any offer,
  // so the server judges it again from scratch: nothing here decides that the CPU says yes.
  function acceptCounter(counter: Counter) {
    setUserSends(counter.userSends);
    send(counter.userSends);
  }

  // One side of the offer: a checkbox per pick, with its chart value and the side's total.
  function side(title: string, owned: Tradable[], chosen: number[], setChosen: (next: number[]) => void) {
    return (
      <div>
        <h3 className="font-semibold">{title}</h3>
        <ul className="max-h-56 overflow-y-auto">
          {owned.map((pick) => {
            const checked = chosen.includes(pick.overall);
            return (
              <li key={pick.overall}>
                <label className="flex items-center gap-2 py-0.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && chosen.length >= MAX_PICKS_PER_SIDE}
                    onChange={() => {
                      setMessage(null);
                      setChosen(checked ? chosen.filter((o) => o !== pick.overall) : [...chosen, pick.overall]);
                    }}
                  />
                  {pickLabel(pick)}: {pickValue(pick.overall).toFixed(1)}
                </label>
              </li>
            );
          })}
        </ul>
        <p className="mt-1 font-semibold">Total: {total(chosen).toFixed(1)}</p>
      </div>
    );
  }

  return (
    <Dialog onOpenChange={(open) => open && reset()}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Propose trade</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>Propose a trade</DialogTitle>
        <DialogDescription>
          Choose up to {MAX_PICKS_PER_SIDE} picks a side. Whoever gets the most valuable pick has to send at least 2.
          Picks from later rounds and from 2028 and 2029 can be traded too, even if this mock does not draft them.
        </DialogDescription>

        <div className="flex flex-wrap gap-4">
          {userTeams.length > 1 && (
            <label>
              Your team{" "}
              <select
                className="rounded border bg-background px-1"
                value={userTeamId}
                onChange={(event) => {
                  setUserTeamId(event.target.value);
                  setUserSends([]);
                  setMessage(null);
                }}
              >
                {userTeams.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Trade with{" "}
            <select
              className="rounded border bg-background px-1"
              value={cpuTeamId}
              onChange={(event) => {
                setCpuTeamId(event.target.value);
                setCpuSends([]);
                setMessage(null);
              }}
            >
              <option value="">choose a team</option>
              {cpuTeams.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {side(`${userTeamId} sends`, picksOf(userTeamId), userSends, setUserSends)}
          {cpuTeamId ? (
            side(`${cpuTeamId} sends`, picksOf(cpuTeamId), cpuSends, setCpuSends)
          ) : (
            <p className="text-muted-foreground">Choose a team to see its picks.</p>
          )}
        </div>

        {/* An arrow function, so a click does not pass the click event in as the list of picks. */}
        <Button onClick={() => send()} disabled={submitting || userSends.length === 0 || cpuSends.length === 0}>
          {submitting ? "Sending..." : "Send offer"}
        </Button>
        {message && (
          <div role="status">
            <p>{message.text}</p>
            {message.quote && <blockquote className="mt-1 border-l-2 pl-2 italic">{message.quote}</blockquote>}
            {counter && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <p>
                  {cpuTeamId} would accept if you also add {counterLabel} ({pickValue(counter.extraPick).toFixed(1)}).
                </p>
                <Button variant="outline" size="sm" onClick={() => acceptCounter(counter)} disabled={submitting}>
                  Accept counter
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
