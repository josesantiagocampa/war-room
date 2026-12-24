"use client";

import { useEffect, useRef, useState } from "react";
import type { BoardPick } from "./draft-board";

// One note about a finished round, as POST /rounds sends it back.
export type RoundNoteView = { round: number; text: string };

// Null means the notes could not be loaded.
async function fetchNotes(mockId: string): Promise<RoundNoteView[] | null> {
  try {
    const response = await fetch(`/api/mocks/${mockId}/rounds`, { method: "POST" });
    return response.ok ? ((await response.json()) as { notes: RoundNoteView[] }).notes : null;
  } catch {
    return null;
  }
}

// What the AI GMs' commentators said about each finished round (D63). The server writes a note once a
// round is complete and saves it; this asks when the board has a finished round it has no note for, and
// never blocks a pick, because it is a separate request. If a request fails nothing is shown and the
// next page load asks again.
export default function RoundCommentary({
  mockId,
  picks,
  rounds,
  initial,
}: {
  mockId: string;
  picks: BoardPick[];
  rounds: number;
  initial: RoundNoteView[];
}) {
  const [notes, setNotes] = useState(initial);
  // A ref keeps its value between renders, and changing it does not redraw anything. It holds the one
  // request made for this set of finished rounds, so React running the effect twice in development
  // does not send it twice (the same pattern as cpu-offers.tsx).
  const request = useRef<{ key: string; answer: Promise<RoundNoteView[] | null> } | null>(null);

  // Rounds before the last one drafted whose picks all have a player. The last round has no note: the
  // recap covers it.
  const finished = Array.from({ length: rounds - 1 }, (_, index) => index + 1).filter((round) => {
    const inRound = picks.filter((pick) => pick.round === round);
    return inRound.length > 0 && inRound.every((pick) => pick.prospectId !== null);
  });
  const key = finished.join(",");
  const missingNote = finished.some((round) => !notes.some((note) => note.round === round));

  useEffect(() => {
    if (!missingNote) return;
    let ignore = false;
    if (request.current?.key !== key) request.current = { key, answer: fetchNotes(mockId) };
    request.current.answer.then((answer) => {
      if (!ignore && answer) setNotes(answer);
    });
    // The cleanup: React calls it before the next run, so a slow old answer is thrown away.
    return () => {
      ignore = true;
    };
  }, [mockId, key, missingNote]);

  if (notes.length === 0) return null;
  return (
    <section className="mt-4">
      <h2 className="mb-1 font-semibold">Round commentary</h2>
      <ul className="space-y-1 text-sm">
        {notes.map((note) => (
          <li key={note.round}>
            <span className="font-semibold">Round {note.round}:</span> {note.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
