import Link from "next/link";

// No "use client" and no state, so this is a server component like app/prospects/page.tsx:
// it renders once and the browser receives finished HTML.

// What a visitor can do today. Plain strings in a module-level array, so the JSX below
// only loops over them and the wording is easy to change in one place.
const FEATURES: string[] = [
  "Draft up to 3 rounds against CPU teams that pick by roster need, each run by one of three GM personas.",
  "Propose trades using picks from all seven rounds and from 2028 and 2029. Code judges every offer, an AI GM replies, and a declined offer gets one counter.",
  "Take trade-up calls from CPU teams while you are on the clock.",
  "Get a grade for every team, and share the results with a link.",
];

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-2 text-3xl font-bold">War Room</h1>
      <p className="mb-6 text-lg text-zinc-600 dark:text-zinc-400">
        An NFL mock draft simulator where AI GMs negotiate trades within a deterministic value
        model and grade every draft.
      </p>

      {/* <Link> is Next.js's <a>: clicking it swaps the page without a full browser reload. */}
      <div className="mb-8 flex flex-wrap gap-3">
        <Link
          href="/new"
          className="rounded bg-foreground px-4 py-2 font-medium text-background"
        >
          Start a new mock
        </Link>
        <Link href="/prospects" className="rounded border px-4 py-2 font-medium">
          Browse the prospect board
        </Link>
        <Link href="/draft-order" className="rounded border px-4 py-2 font-medium">
          View the draft order
        </Link>
      </div>

      <section>
        <h2 className="mb-1 font-semibold">What you can do</h2>
        <ul className="list-inside list-disc space-y-1 text-sm">
          {FEATURES.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
