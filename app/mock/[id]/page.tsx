import { notFound } from "next/navigation";
import { getGrades, getMock } from "@/lib/mocks";
import { getAllProspects } from "@/lib/prospects";
import DraftBoard from "./draft-board";
import Grades from "./grades";

// Same reason as app/new/page.tsx: the picks change on every request, so nothing may be saved at build time.
export const dynamic = "force-dynamic";

// A server component, so it can read the database directly (D41). In this version of Next.js
// `params` is a Promise, so it has to be awaited.
export default async function MockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [mock, prospects, grades] = await Promise.all([getMock(id), getAllProspects(), getGrades(id)]);

  // `notFound()` throws, which stops rendering and shows the 404 page. Afterwards TypeScript
  // knows `mock` is not null.
  if (!mock) notFound();

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Mock draft</h1>
      {/* `grades` is null until the last pick is made. */}
      {grades && <Grades grades={grades} userTeams={mock.userTeams} />}
      <DraftBoard
        mockId={mock.id}
        userTeams={mock.userTeams}
        initialPicks={mock.mockPicks}
        initialOffBoard={mock.offBoardPicks}
        // Everything in props is sent to the browser, so only the fields the board shows go across
        // (no height or weight). `getAllProspects` already sorts best-ranked first.
        prospects={prospects.map((p) => ({
          id: p.id,
          name: p.name,
          position: p.position,
          school: p.school,
          boardRank: p.boardRank,
          active: p.active,
        }))}
      />
    </main>
  );
}
