import Link from "next/link";

// No "use client" and no state, so this is a server component like app/prospects/page.tsx:
// it renders once and the browser receives finished HTML.

// "Done" = a visitor could check it today, "Planned" = everything else, started or not.
// A list left empty is simply not shown.
const STATUS: { heading: string; items: string[] }[] = [
  {
    heading: "Done",
    items: [
      "Prospect board with 150 ranked prospects",
      "Seeded CPU draft engine using team needs and GM personas",
      "API to create and load a mock draft",
    ],
  },
  {
    heading: "Planned",
    items: [
      "Playable draft board in the browser",
      "Pick and advance endpoints with stale-request protection",
      "AI-generated trades and GM messages",
      "Draft grades",
      "Sign-in and shareable mocks",
    ],
  },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-2 text-3xl font-bold">War Room</h1>
      <p className="mb-6 text-lg text-zinc-600 dark:text-zinc-400">
        An NFL mock draft simulator where CPU teams draft by their roster needs and one of three
        GM personas, with AI-generated trades coming next.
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

      {STATUS.filter((group) => group.items.length > 0).map((group) => (
        <section key={group.heading} className="mb-4">
          <h2 className="mb-1 font-semibold">{group.heading}</h2>
          <ul className="list-inside list-disc text-sm">
            {group.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
