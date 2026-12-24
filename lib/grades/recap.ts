import { z } from "zod";
import type { Position } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import type { TeamGrade } from "@/lib/grades/grade";
import { askClaude } from "@/lib/llm/client";

// The facts a draft recap is written from (D62). Everything here is worked out by code from the saved
// picks, trades and grades; the model is only asked to put it in words, so it cannot change a grade.

// A pick only counts as a steal or a reach when the player went at least this many spots away from his
// board rank. Smaller gaps are ordinary noise in a mock.
export const MIN_GAP = 10;
// How many steals, reaches and trades the recap is told about.
export const LIST_SIZE = 3;

export type MockPickRow = { overall: number; teamId: string; prospectId: string | null };
export type ProspectRow = { id: string; name: string; position: Position; boardRank: number };
// An accepted trade, as stored. "cpuReceives" is what the user's team sent, in chart points.
export type TradeRow = { userTeamId: string; cpuTeamId: string; cpuReceives: number; cpuGives: number };

export type RecapPick = {
  overall: number;
  teamId: string;
  name: string;
  position: Position;
  boardRank: number;
  gap: number; // how many spots from his board rank he was taken, always above MIN_GAP - 1
};

export type RecapTrade = { userTeamId: string; cpuTeamId: string; userSent: number; cpuSent: number };
export type RecapGrade = { teamId: string; letter: string; score: number };

export type RecapFacts = {
  steals: RecapPick[]; // taken later than ranked
  reaches: RecapPick[]; // taken earlier than ranked
  tradeCount: number;
  bigTrades: RecapTrade[]; // the ones that moved the most chart points
  best: RecapGrade | null;
  worst: RecapGrade | null; // null when only one team has a grade
  yours: RecapGrade[];
};

const toGrade = ({ teamId, letter, score }: TeamGrade): RecapGrade => ({ teamId, letter, score });

// Biggest gap first; equal gaps go to the earlier pick so the answer never depends on input order.
const byGap = (a: RecapPick, b: RecapPick) => b.gap - a.gap || a.overall - b.overall;

// Pure. `grades` is the whole table, best first (that is how `gradeDraft` returns it).
export function recapFacts(
  mockPicks: MockPickRow[],
  prospects: ProspectRow[],
  trades: TradeRow[],
  grades: TeamGrade[],
  userTeams: string[],
): RecapFacts {
  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));

  // `gap` is positive when the player went later than his rank (a steal) and negative when earlier (a reach).
  const taken = mockPicks.flatMap((pick) => {
    const prospect = pick.prospectId === null ? undefined : prospectById.get(pick.prospectId);
    // `flatMap` returning [] drops the pick: a finished draft has a player on every pick, so this is only a guard.
    if (!prospect) return [];
    return [{ pick, prospect, gap: pick.overall - prospect.boardRank }];
  });

  const asRecapPick = ({ pick, prospect }: (typeof taken)[number], gap: number): RecapPick => ({
    overall: pick.overall,
    teamId: pick.teamId,
    name: prospect.name,
    position: prospect.position,
    boardRank: prospect.boardRank,
    gap,
  });

  const steals = taken
    .filter((row) => row.gap >= MIN_GAP)
    .map((row) => asRecapPick(row, row.gap))
    .sort(byGap)
    .slice(0, LIST_SIZE);
  const reaches = taken
    .filter((row) => -row.gap >= MIN_GAP)
    .map((row) => asRecapPick(row, -row.gap))
    .sort(byGap)
    .slice(0, LIST_SIZE);

  // A trade moved as many points as the bigger side gave up.
  const moved = (trade: TradeRow) => Math.max(trade.cpuReceives, trade.cpuGives);
  const bigTrades = [...trades]
    .sort((a, b) => moved(b) - moved(a))
    .slice(0, LIST_SIZE)
    .map((trade) => ({
      userTeamId: trade.userTeamId,
      cpuTeamId: trade.cpuTeamId,
      userSent: trade.cpuReceives,
      cpuSent: trade.cpuGives,
    }));

  return {
    steals,
    reaches,
    tradeCount: trades.length,
    bigTrades,
    best: grades.length > 0 ? toGrade(grades[0]) : null,
    worst: grades.length > 1 ? toGrade(grades[grades.length - 1]) : null,
    yours: grades.filter((grade) => userTeams.includes(grade.teamId)).map(toGrade),
  };
}

// Exported so the round commentary (lib/grades/round-notes.ts) words picks and trades the same way.
export const pickText = ({ overall, teamId, name, position, boardRank, gap }: RecapPick, how: "later" | "earlier") =>
  `pick ${overall}, ${teamId} took ${name} (${position}, ranked ${boardRank} on the board), ${gap} spots ${how} than ranked`;

const gradeText = ({ teamId, letter, score }: RecapGrade) => `${teamId} ${letter} (score ${score})`;

export const tradeText = ({ userTeamId, cpuTeamId, userSent, cpuSent }: RecapTrade) =>
  `${userTeamId} and ${cpuTeamId} (${userTeamId} sent ${userSent.toFixed(1)} chart points, ${cpuTeamId} sent ${cpuSent.toFixed(1)})`;

// The exact text the model reads. Every number it may repeat is in here, and a list that is empty
// says so, so the model has nothing to fill in from its own memory.
export function recapText(facts: RecapFacts): string {
  const list = (items: string[], none: string) => (items.length === 0 ? none : items.join("; "));

  return [
    `Best grade: ${facts.best ? gradeText(facts.best) : "none"}. Lowest grade: ${facts.worst ? gradeText(facts.worst) : "none"}.`,
    `Your teams: ${list(facts.yours.map(gradeText), "none graded")}.`,
    `Biggest steals (players taken later than their board rank): ${list(
      facts.steals.map((pick) => pickText(pick, "later")),
      `none, nobody fell ${MIN_GAP} or more spots`,
    )}.`,
    `Biggest reaches (players taken earlier than their board rank): ${list(
      facts.reaches.map((pick) => pickText(pick, "earlier")),
      `none, nobody went ${MIN_GAP} or more spots early`,
    )}.`,
    `Trades made: ${facts.tradeCount}.${
      facts.bigTrades.length === 0 ? "" : ` Biggest: ${facts.bigTrades.map(tradeText).join("; ")}.`
    }`,
  ].join("\n");
}

const recapSchema = z.object({ recap: z.string().min(1).max(700) });

// One model call. Returns the paragraph, or null when the model gave nothing usable, so the caller
// saves nothing and a later view tries again (D62).
export async function writeRecap(mockId: string, facts: RecapFacts): Promise<string | null> {
  const system = [
    "You write a short recap of a finished mock football draft for the results page of a game.",
    "Write one paragraph of three or four sentences, under 600 characters, about the draft as a whole.",
    "Use only the facts given: the grades, the steals and reaches, and the trades.",
    "Do not mention injuries, statistics, other players or teams, or any number that is not in the facts.",
    "Do not describe how grades are calculated, and do not question a grade.",
    "Name no real people other than the players listed, and no brands.",
  ].join(" ");

  const reply = await askClaude({
    mockId,
    purpose: "recap",
    system,
    prompt: recapText(facts),
    schema: recapSchema,
    fallback: { recap: "" },
    // Room for a paragraph plus the JSON around it, so a reply is not cut off.
    maxTokens: 400,
    // Asked for once the draft is over, so it may use the calls kept back for the end (D62).
    endOfDraft: true,
  });

  const text = reply.recap.trim();
  return text === "" ? null : text;
}

// The recap of a finished mock: the saved one, or, the first time, written now and saved. Returns null
// when there is none, because the recap is extra: a failure here must never take the results page
// down with it (D62).
export async function getRecap(
  mock: { id: string; userTeams: string[]; mockPicks: MockPickRow[] },
  grades: TeamGrade[],
  prospects: ProspectRow[],
): Promise<string | null> {
  try {
    const row = await prisma.mock.findUnique({ where: { id: mock.id }, select: { recap: true } });
    if (row?.recap) return row.recap;

    // Accepted trades only, as the grades use (`getGrades` in lib/mocks.ts).
    const trades = await prisma.trade.findMany({
      where: { mockId: mock.id, accepted: true },
      select: { userTeamId: true, cpuTeamId: true, cpuReceives: true, cpuGives: true },
    });
    const recap = await writeRecap(mock.id, recapFacts(mock.mockPicks, prospects, trades, grades, mock.userTeams));
    if (recap === null) return null;

    // Only while nothing is saved yet: if another viewer got there first, theirs stays (D62).
    // For a plain text column `recap: null` means "is NULL" (a Json column like `gradeNotes` needs `Prisma.DbNull`).
    // A failed save must not lose a recap that already arrived: it shows this once and the next view writes it again.
    await prisma.mock
      .updateMany({ where: { id: mock.id, recap: null }, data: { recap } })
      .catch((error: unknown) => console.error("could not save the recap", error instanceof Error ? error.message : error));
    return recap;
  } catch (error) {
    console.error("could not get the recap", error instanceof Error ? error.message : error);
    return null;
  }
}
