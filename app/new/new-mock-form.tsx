"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
// `import type` is erased at build time, so none of lib/api/errors.ts ends up in the browser bundle.
import type { ApiError } from "@/lib/api/errors";

// The text shown beside the chaos slider. 0 is the most predictable draft, 1 the most random.
export function chaosLabel(temp: number): string {
  // TODO(human): replace this placeholder with your own names. Decide what the label says at 0,
  // somewhere in the middle and at 1 (for example, return a different string for each range of temp).
  if (temp <= 0.2) {
    return "Classic";
  }
  else if (temp >= 0.8) {
    return "Chaos!";
  }
  else {
    return "Regular";
  }
}

// Marked "use client" because it holds state and reacts to clicks, which only the browser can do.
// `teamIds` arrives as a prop from app/new/page.tsx, which is a server component.
export default function NewMockForm({ teamIds }: { teamIds: string[] }) {
  const router = useRouter();

  // Everything the form has to remember between renders. Each setter call redraws the component.
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [rounds, setRounds] = useState(3);
  const [temp, setTemp] = useState(0.5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Never changes the array in place: React redraws only when it receives a new array.
  function toggleTeam(id: string) {
    setSelectedTeams((current) => (current.includes(id) ? current.filter((team) => team !== id) : [...current, id]));
  }

  async function start() {
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/mocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rounds, temp, userTeams: selectedTeams }),
      });
      if (response.ok) {
        // `as` tells the compiler what to assume; unlike Zod it checks nothing at runtime.
        const { id } = (await response.json()) as { id: string };
        // Returns without re-enabling the button, so a second click can not start a second mock while navigating.
        router.push(`/mock/${id}`);
        return;
      }
      // Every error from the API has one shape (D38), so the message can be shown as it is.
      const failure = (await response.json()) as ApiError;
      setError(failure.error.message);
    } catch {
      // fetch throws when the network is down, and .json() throws on a body that is not JSON.
      setError("could not reach the server, please try again");
    }
    setSubmitting(false);
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 font-semibold">Your teams ({selectedTeams.length} selected)</h2>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {teamIds.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={selectedTeams.includes(id)}
              onClick={() => toggleTeam(id)}
              className="rounded border px-2 py-1 text-sm aria-pressed:bg-black aria-pressed:text-white"
            >
              {id}
            </button>
          ))}
        </div>
      </section>

      <section>
        <label className="mb-2 block font-semibold" htmlFor="rounds">
          Rounds
        </label>
        <select
          id="rounds"
          value={rounds}
          onChange={(event) => setRounds(Number(event.target.value))}
          className="rounded border px-2 py-1"
        >
          <option value={1}>1</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
        </select>
      </section>

      <section>
        <label className="mb-2 block font-semibold" htmlFor="temp">
          Chaos: {chaosLabel(temp)}
        </label>
        <input
          id="temp"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={temp}
          onChange={(event) => setTemp(Number(event.target.value))}
          className="w-full"
        />
      </section>

      <button
        type="button"
        onClick={start}
        disabled={submitting || selectedTeams.length === 0}
        className="rounded bg-black px-4 py-2 text-white disabled:opacity-40"
      >
        {submitting ? "Starting..." : "Start mock"}
      </button>

      {error && <p role="alert">{error}</p>}
    </div>
  );
}
