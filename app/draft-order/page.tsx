import { getDraftOrder } from "@/lib/draft-order";

// Render on every request, for the same reason as app/prospects/page.tsx: otherwise the query
// would run once during `next build` and a re-seed would not show until the next deploy.
export const dynamic = "force-dynamic";

// A server component (no "use client"), so it can be `async` and read the database directly.
export default async function DraftOrderPage() {
  // If the query throws, the error escapes to app/error.tsx.
  const slots = await getDraftOrder();

  // Same rule as the prospects page: an empty table means the seed was never run.
  if (slots.length === 0) {
    throw new Error("No draft slots in the database. Has the seed been run?");
  }

  // Every row carries the same date; this is when the order was last copied into the database.
  const asOf = slots[0].asOf.toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-1 text-2xl font-bold">Draft order</h1>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        {slots.length} picks, as of {asOf}. Each team shown owns the pick today.
      </p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-2 pr-4">Round</th>
            <th className="pr-4">Pick</th>
            <th className="pr-4">Team</th>
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => (
            <tr key={slot.overall} className="border-b">
              <td className="py-1 pr-4">{slot.round}</td>
              <td className="pr-4">{slot.overall}</td>
              <td className="pr-4">{slot.teamId}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
