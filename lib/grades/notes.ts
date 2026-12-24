import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Position } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import type { TeamGrade } from "@/lib/grades/grade";
import { askClaude } from "@/lib/llm/client";

// Short written explanations of a team's grade (D60). The grade is computed by code before any of
// this runs and nothing here can change it: the model is handed the numbers and only puts them in words.

export type NotePick = { overall: number; name: string; position: Position; boardRank: number };

// Everything the model is allowed to know about one team.
export type NoteFacts = {
  grade: TeamGrade;
  rank: number; // 1 = best grade
  teamCount: number;
  needs: Position[];
  picks: NotePick[];
};

type MockPickRow = { overall: number; teamId: string; prospectId: string | null };
type ProspectRow = { id: string; name: string; position: Position; boardRank: number };

// Pure. `grades` is the whole table, best first (that is how `gradeDraft` returns it), so a team's
// place in it is its rank.
export function noteFacts(
  grade: TeamGrade,
  grades: TeamGrade[],
  needs: Position[],
  mockPicks: MockPickRow[],
  prospects: ProspectRow[],
): NoteFacts {
  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));
  const picks = mockPicks
    .filter((pick) => pick.teamId === grade.teamId)
    .flatMap((pick) => {
      const prospect = pick.prospectId === null ? undefined : prospectById.get(pick.prospectId);
      // `flatMap` returning [] drops the pick; a graded team's picks all have a player, so this is only a guard.
      return prospect ? [{ overall: pick.overall, name: prospect.name, position: prospect.position, boardRank: prospect.boardRank }] : [];
    })
    .sort((a, b) => a.overall - b.overall);

  return {
    grade,
    rank: grades.findIndex((other) => other.teamId === grade.teamId) + 1,
    teamCount: grades.length,
    needs,
    picks,
  };
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;

// One team as the model reads it. Every number the model may repeat is in this text.
export function factsText({ grade, rank, teamCount, needs, picks }: NoteFacts): string {
  const trades = grade.tradeNet === 0 ? "no trade points" : `${signed(grade.tradeNet)} trade points`;
  const futures =
    grade.futuresCount === 0 && grade.futuresValue === 0
      ? "no change in 2028 and 2029 picks"
      : `${grade.futuresCount > 0 ? "+" : ""}${grade.futuresCount} picks in 2028 and 2029`;
  const players = picks
    .map((pick) => `pick ${pick.overall} ${pick.name} (${pick.position}, ranked ${pick.boardRank} on the board)`)
    .join("; ");

  return (
    `Team ${grade.teamId}. Grade ${grade.letter}, score ${grade.score}, ranked ${rank} of ${teamCount}. ` +
    `Value ${Math.round(grade.value * 100)}% (over 100% means better players than the picks used would suggest). ` +
    `Needs: ${needs.slice(0, 3).join(", ") || "none"}; filled ${grade.needsFilled} of ${grade.needsCounted}. ` +
    `${trades}; ${futures}. Players: ${players}.`
  );
}

const notesSchema = z.object({
  notes: z.array(z.object({ teamId: z.string(), note: z.string().min(1).max(200) })),
});

// One model call for all the teams asked about. Returns team id -> sentence, or null when the model
// gave nothing usable, so the caller saves nothing and a later view tries again (D60).
export async function explainTeams(mockId: string, facts: NoteFacts[]): Promise<Record<string, string> | null> {
  // Nobody to explain, so nothing to pay for.
  if (facts.length === 0) return null;

  const system = [
    "You write short explanations of draft grades for teams in a mock football draft game.",
    "For each team listed, write one or two sentences, under 180 characters, saying why it earned its grade.",
    "Use only the facts given for that team: its grade, rank, value, needs, trade points and players.",
    "Do not mention injuries, statistics, other players or teams, or any number that is not in the facts.",
    "Do not describe how grades are calculated. Name no real people other than the players listed, and no brands.",
  ].join(" ");

  const reply = await askClaude({
    mockId,
    purpose: "grade_notes",
    system,
    prompt: facts.map(factsText).join("\n"),
    schema: notesSchema,
    fallback: { notes: [] },
    // Room for one sentence per team plus the JSON around it, so a reply is not cut off.
    maxTokens: 100 + 80 * facts.length,
    // Asked for once the draft is over, so it may use the calls kept back for the end (D62).
    endOfDraft: true,
  });

  // The model could name a team that was not asked about; only the asked ones are kept.
  const asked = new Set(facts.map((fact) => fact.grade.teamId));
  const entries = reply.notes.filter(({ teamId }) => asked.has(teamId)).map(({ teamId, note }) => [teamId, note] as const);
  return entries.length === 0 ? null : Object.fromEntries(entries);
}

const savedSchema = z.record(z.string(), z.string());

// The notes for the user's teams in a finished mock: the saved ones, or, the first time, written now
// and saved. Always returns something (an empty object when there are none), because the explanations
// are extra: a failure here must never take the results page down with it.
export async function getGradeNotes(
  mock: { id: string; userTeams: string[]; mockPicks: MockPickRow[] },
  grades: TeamGrade[],
  prospects: ProspectRow[],
): Promise<Record<string, string>> {
  try {
    const row = await prisma.mock.findUnique({ where: { id: mock.id }, select: { gradeNotes: true } });
    const saved = savedSchema.safeParse(row?.gradeNotes);
    if (saved.success) return saved.data;

    // A user team that made no picks has no grade, so it has nothing to explain.
    const mine = grades.filter((grade) => mock.userTeams.includes(grade.teamId));
    if (mine.length === 0) return {};

    const teams = await prisma.team.findMany({
      where: { id: { in: mine.map((grade) => grade.teamId) } },
      select: { id: true, needs: true },
    });
    const needsByTeam = new Map(teams.map((team) => [team.id, team.needs]));
    const facts = mine.map((grade) => noteFacts(grade, grades, needsByTeam.get(grade.teamId) ?? [], mock.mockPicks, prospects));

    const notes = await explainTeams(mock.id, facts);
    if (notes === null) return {};

    // Only while nothing is saved yet: if another viewer got there first, theirs stays (D60).
    // `Prisma.DbNull` is how a filter says "the column is SQL NULL"; plain `null` would mean JSON null.
    // A failed save must not lose notes that already arrived: they show this once and the next view writes them again.
    await prisma.mock
      .updateMany({ where: { id: mock.id, gradeNotes: { equals: Prisma.DbNull } }, data: { gradeNotes: notes } })
      .catch((error: unknown) => console.error("could not save the grade notes", error instanceof Error ? error.message : error));
    return notes;
  } catch (error) {
    console.error("could not get the grade notes", error instanceof Error ? error.message : error);
    return {};
  }
}
