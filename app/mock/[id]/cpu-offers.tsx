"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api/errors";
import type { OfferWithMessage } from "@/lib/llm/offer-messages";
import { pickName } from "@/lib/trades/future-picks";
import type { CpuOffer } from "@/lib/trades/offers";
import type { BoardPick, OffBoardPick } from "./draft-board";

// What POST /offers sends back: the offers, and the pick they are for.
type OffersAnswer = { overall: number | null; offers: OfferWithMessage[] };

// Null means the offers could not be loaded.
async function fetchOffers(mockId: string): Promise<OffersAnswer | null> {
  try {
    const response = await fetch(`/api/mocks/${mockId}/offers`, { method: "POST" });
    return response.ok ? ((await response.json()) as OffersAnswer) : null;
  } catch {
    return null;
  }
}

// The CPU teams calling about the pick you are on the clock with (D49). Ignoring one needs no
// button: just make your pick.
export default function CpuOffers({
  mockId,
  picks,
  offBoard,
  onClock,
  onTraded,
  onStale,
}: {
  mockId: string;
  picks: BoardPick[];
  offBoard: OffBoardPick[];
  onClock: BoardPick;
  onTraded: (picks: BoardPick[], offBoard: OffBoardPick[]) => void;
  onStale: () => Promise<void>;
}) {
  // Changes when any pick changes owner or player, which is when the offers have to be asked for again.
  // Off-board owners count too (D54): the offers are built from them, and a trade of late picks alone
  // leaves the board rows as they were.
  const boardKey = [
    ...picks.map((pick) => `${pick.teamId}:${pick.prospectId ?? ""}`),
    ...offBoard.map((pick) => pick.teamId),
  ].join("|");
  // A ref keeps its value between renders, and changing it does not redraw anything.
  const request = useRef<{ key: string; answer: Promise<OffersAnswer | null> } | null>(null);
  // The answer is stored with the board it belongs to, so offers for an older board are never shown.
  const [loaded, setLoaded] = useState<{ key: string; answer: OffersAnswer | null } | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Runs after the screen is drawn, the first time and whenever `mockId` or `boardKey` changes.
  useEffect(() => {
    let ignore = false;
    if (request.current?.key !== boardKey) request.current = { key: boardKey, answer: fetchOffers(mockId) };
    request.current.answer.then((answer) => {
      if (!ignore) setLoaded({ key: boardKey, answer });
    });
    // The cleanup: React calls it before the next run, so a slow old answer is thrown away.
    return () => {
      ignore = true;
    };
  }, [mockId, boardKey]);

  async function accept(offer: CpuOffer) {
    setAccepting(true);
    setError(null);
    try {
      const response = await fetch(`/api/mocks/${mockId}/offers/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overall: onClock.overall, cpuTeamId: offer.cpuTeamId, cpuSends: offer.cpuSends }),
      });
      if (response.ok) {
        const body = (await response.json()) as { picks: BoardPick[]; offBoardPicks: OffBoardPick[] };
        onTraded(body.picks, body.offBoardPicks);
      } else {
        const failure = (await response.json()) as ApiError;
        setError(failure.error.message);
        await onStale();
      }
    } catch {
      setError("could not reach the server, please try again");
    }
    setAccepting(false);
  }

  const answer = loaded?.key === boardKey ? loaded.answer : undefined;

  function content() {
    if (answer === undefined) return <p>Checking for calls...</p>;
    if (answer === null) return <p>Could not load trade offers. Reload the page to try again.</p>;
    if (answer.overall !== onClock.overall) return <p>The board is out of date. Reload the page.</p>;
    if (answer.offers.length === 0) return <p>No one is calling about this pick.</p>;
    return (
      <ul className="divide-y">
        {answer.offers.map((offer) => (
          <li key={offer.cpuTeamId} className="flex items-center justify-between gap-2 py-1">
            <div>
              <p>
                <span className="font-semibold">{offer.cpuTeamId}:</span> &ldquo;{offer.message}&rdquo;
              </p>
              <p>
                You get {offer.cpuSends.map(pickName).join(", ")} ({offer.cpuGives.toFixed(1)}) for{" "}
                {pickName(onClock.overall)} ({offer.cpuReceives.toFixed(1)}).
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => accept(offer)} disabled={accepting}>
              Accept
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="mb-3 rounded border p-2 text-sm" aria-live="polite">
      <h3 className="font-semibold">Trade calls</h3>
      {content()}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
