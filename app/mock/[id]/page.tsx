import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGradeNotes } from "@/lib/grades/notes";
import { getRecap } from "@/lib/grades/recap";
import { savedRoundNotes } from "@/lib/grades/round-notes";
import { getGrades, getMock } from "@/lib/mocks";
import { getAllProspects } from "@/lib/prospects";
import CopyLinkButton from "./copy-link-button";
import DraftBoard from "./draft-board";
import Grades from "./grades";

// Same reason as app/new/page.tsx: the picks change on every request, so nothing may be saved at build time.
export const dynamic = "force-dynamic";

// `generateMetadata` and the page below both need the mock and its grades. React's `cache` remembers
// the answer for the length of one request, so each query runs once instead of twice. (Next.js does
// this by itself for `fetch`, but not for Prisma calls.)
const loadMock = cache(getMock);
const loadGrades = cache(getGrades);

// Next.js calls this with the same `params` as the page and puts the result in the page's <head>.
// Chat apps read those tags to build the link preview.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const [mock, grades] = await Promise.all([loadMock(id), loadGrades(id)]);

  // `grades` is null until the last pick is made. A user team with no picks has no grade, so it
  // is left out; if that leaves nothing, the generic title below is used.
  const yours = mock && grades ? grades.filter((grade) => mock.userTeams.includes(grade.teamId)) : [];
  if (!mock || yours.length === 0) {
    return { title: "Mock draft", openGraph: { title: "Mock draft", description: "A mock draft in progress." } };
  }

  const title = `${yours.map((grade) => `${grade.teamId} ${grade.letter}`).join(", ")} · mock draft`;
  const description = `${mock.rounds}-round mock draft graded against every team.`;
  return { title, description, openGraph: { title, description } };
}

// A server component, so it can read the database directly (D41). In this version of Next.js
// `params` is a Promise, so it has to be awaited.
export default async function MockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [mock, prospects, grades, roundNotes] = await Promise.all([
    loadMock(id),
    getAllProspects(),
    loadGrades(id),
    // Only what is saved: a round that has just finished is written later, by the board, so no pick or page waits on it (D63).
    savedRoundNotes(id),
  ]);

  // `notFound()` throws, which stops rendering and shows the 404 page. Afterwards TypeScript
  // knows `mock` is not null.
  if (!mock) notFound();

  // The first view of a finished mock waits here while the model writes the explanations and the
  // recap (up to 5 s); after that both are read from the database. Neither throws, so the page renders
  // either way (D60, D62). `Promise.all` starts both calls at once, so the wait is one 5 s limit at
  // worst, not two. The `Promise.resolve(...)` branches are for an unfinished draft, which has neither.
  const [notes, recap] = await Promise.all([
    grades ? getGradeNotes(mock, grades, prospects) : Promise.resolve<Record<string, string>>({}),
    grades ? getRecap(mock, grades, prospects) : Promise.resolve<string | null>(null),
  ]);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Mock draft</h1>
        {/* Only a finished draft has results worth sharing. */}
        {grades && <CopyLinkButton />}
      </div>
      {/* `grades` is null until the last pick is made. */}
      {grades && <Grades grades={grades} userTeams={mock.userTeams} notes={notes} recap={recap} />}
      <DraftBoard
        mockId={mock.id}
        userTeams={mock.userTeams}
        initialPicks={mock.mockPicks}
        initialOffBoard={mock.offBoardPicks}
        rounds={mock.rounds}
        initialRoundNotes={roundNotes}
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
