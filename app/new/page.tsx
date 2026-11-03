import { prisma } from "@/lib/db";
import NewMockForm from "./new-mock-form";

// Same reason as app/prospects/page.tsx: without this, the team query would run once during
// `next build` (where CI has no database) and the saved result would be served forever.
export const dynamic = "force-dynamic";

// A server component: it reads the database and hands the result to the client form as a prop.
// Only the ids travel to the browser (D41); the team id is the abbreviation, which is all we display.
export default async function NewMockPage() {
  const teams = await prisma.team.findMany({ select: { id: true }, orderBy: { id: "asc" } });

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl font-bold">New mock draft</h1>
      <NewMockForm teamIds={teams.map((team) => team.id)} />
    </main>
  );
}
