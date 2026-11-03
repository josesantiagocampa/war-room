import { getProspects } from "@/lib/prospects";

// Render on every request. Without this, Next.js would run the query once during `next build`
// and serve that saved HTML; re-seeding the database would not show up until the next deploy.
export const dynamic = "force-dynamic";

// The heights are stored as whole inches (D21); 76 becomes 6'4".
function formatHeight(inches: number) {
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

// No "use client" at the top, so this is a server component: it runs only on the server,
// and that is why it can be `async` and call the database directly. The browser only
// receives the finished HTML.
export default async function ProspectsPage() {
  // If the query throws, the error escapes to app/error.tsx.
  const prospects = await getProspects();

  // An empty board is not something a visitor can fix (the seed was never run, or the tables
  // were wiped), so it is treated like any other failure: thrown, logged, shown by app/error.tsx.
  if (prospects.length === 0) {
    throw new Error("No active prospects in the database. Has the seed been run?");
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Draft board</h1>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-2 pr-4">#</th>
            <th className="pr-4">Name</th>
            <th className="pr-4">Pos</th>
            <th className="pr-4">School</th>
            <th className="pr-4">Ht</th>
            <th className="pr-4">Wt</th>
          </tr>
        </thead>
        <tbody>
          {prospects.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-1 pr-4">{p.boardRank}</td>
              <td className="pr-4">{p.name}</td>
              <td className="pr-4">{p.position}</td>
              <td className="pr-4">{p.school}</td>
              <td className="pr-4">{formatHeight(p.heightIn)}</td>
              <td className="pr-4">{p.weightLb}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
