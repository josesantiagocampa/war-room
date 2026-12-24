import { z } from "zod";
import type { Position } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { askClaude } from "@/lib/llm/client";
import {
  MIN_GAP,
  pickText,
  recapFacts,
  tradeText,
  type MockPickRow,
  type ProspectRow,
  type RecapPick,
  type RecapTrade,
  type TradeRow,
} from "@/lib/grades/recap";

// Short notes about a round that has just finished (D63). Like the recap (D62), code works out the
// facts from the saved picks and trades, and the model is only asked to put them in words, so a note
// can never change a pick, a trade or a grade.

// A position has "run" in a round when this many players of it went in that round.
export const MIN_RUN = 3;
// How many positions the note is told about, and how many of your own picks it lists.
const RUN_LIST_SIZE = 2;
const YOURS_LIST_SIZE = 6;

export type RoundPickRow = MockPickRow & { round: number };
// An accepted trade. `atOverall` is the pick that was on the clock when it was made.
export type RoundTradeRow = TradeRow & { atOverall: number };

export type RoundYourPick = { overall: number; teamId: string; name: string; position: Position; boardRank: number };

export type RoundFacts = {
  round: number;
  pickCount: number;
  steals: RecapPick[];
  reaches: RecapPick[];
  positions: { position: Position; count: number }[]; // the ones that ran, most first
  tradeCount: number;
  bigTrades: RecapTrade[];
  yours: RoundYourPick[];
};

// Pure. Only the picks of `round` count, and a trade belongs to the round of the pick that was on the
// clock when it was made. The picks, prospects and trades are the whole mock's.
export function roundFacts(
  round: number,
  mockPicks: RoundPickRow[],
  prospects: ProspectRow[],
  trades: RoundTradeRow[],
  userTeams: string[],
): RoundFacts {
  const picks = mockPicks.filter((pick) => pick.round === round);
  const overalls = new Set(picks.map((pick) => pick.overall));
  const tradesInRound = trades.filter((trade) => overalls.has(trade.atOverall));

  // Steals, reaches, the trade count and the biggest trades come from the same code as the recap,
  // run on this round's picks and trades only. There are no grades to pass.
  const { steals, reaches, tradeCount, bigTrades } = recapFacts(picks, prospects, tradesInRound, [], userTeams);

  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));
  const taken = picks.flatMap((pick) => {
    const prospect = pick.prospectId === null ? undefined : prospectById.get(pick.prospectId);
    // `flatMap` returning [] drops the pick: a finished round has a player on every pick, so this is only a guard.
    return prospect ? [{ pick, prospect }] : [];
  });

  const counts = new Map<Position, number>();
  for (const { prospect } of taken) counts.set(prospect.position, (counts.get(prospect.position) ?? 0) + 1);
  const positions = [...counts]
    .map(([position, count]) => ({ position, count }))
    .filter(({ count }) => count >= MIN_RUN)
    // Most players first; equal counts by name, so the order never depends on how the picks arrived.
    .sort((a, b) => b.count - a.count || a.position.localeCompare(b.position))
    .slice(0, RUN_LIST_SIZE);

  const yours = taken
    .filter(({ pick }) => userTeams.includes(pick.teamId))
    .map(({ pick, prospect }) => ({
      overall: pick.overall,
      teamId: pick.teamId,
      name: prospect.name,
      position: prospect.position,
      boardRank: prospect.boardRank,
    }))
    .sort((a, b) => a.overall - b.overall)
    .slice(0, YOURS_LIST_SIZE);

  return { round, pickCount: picks.length, steals, reaches, positions, tradeCount, bigTrades, yours };
}

// The exact text the model reads. A list with nothing in it says so, so the model has nothing to invent.
export function roundText(facts: RoundFacts): string {
  const list = (items: string[], none: string) => (items.length === 0 ? none : items.join("; "));

  return [
    `Round ${facts.round} of the draft is complete (${facts.pickCount} picks).`,
    `Positions taken most often: ${list(
      facts.positions.map(({ position, count }) => `${position} ${count} times`),
      `none, no position went ${MIN_RUN} or more times`,
    )}.`,
    `Biggest steals this round (players taken later than their board rank): ${list(
      facts.steals.map((pick) => pickText(pick, "later")),
      `none, nobody fell ${MIN_GAP} or more spots`,
    )}.`,
    `Biggest reaches this round (players taken earlier than their board rank): ${list(
      facts.reaches.map((pick) => pickText(pick, "earlier")),
      `none, nobody went ${MIN_GAP} or more spots early`,
    )}.`,
    `Trades made during this round: ${facts.tradeCount}.${
      facts.bigTrades.length === 0 ? "" : ` Biggest: ${facts.bigTrades.map(tradeText).join("; ")}.`
    }`,
    `Picks by your teams this round: ${list(
      facts.yours.map(
        ({ overall, teamId, name, position, boardRank }) =>
          `pick ${overall}, ${teamId} took ${name} (${position}, ranked ${boardRank} on the board)`,
      ),
      "none",
    )}.`,
  ].join("\n");
}

const noteSchema = z.object({ commentary: z.string().min(1).max(400) });

// One model call for one round. Returns the text, or null when the model gave nothing usable, so the
// caller saves nothing and the next load asks again (D63).
export async function writeRoundNote(mockId: string, facts: RoundFacts): Promise<string | null> {
  const system = [
    "You write a short note about one finished round of a mock football draft, like a commentator at the end of a round.",
    "Write two or three sentences, under 350 characters.",
    "Use only the facts given: the positions, the steals and reaches, the trades and the picks of the user's teams.",
    "Do not predict what happens in later rounds, do not mention grades, and do not mention any number that is not in the facts.",
    "Do not mention injuries, statistics, other players or teams. Name no real people other than the players listed, and no brands.",
  ].join(" ");

  const reply = await askClaude({
    mockId,
    purpose: "round_note",
    system,
    prompt: roundText(facts),
    schema: noteSchema,
    fallback: { commentary: "" },
    // Room for a few sentences plus the JSON around them, so a reply is not cut off.
    maxTokens: 250,
    // Written about the draft itself, so it may use the calls kept back for that (D63).
    endOfDraft: true,
  });

  const text = reply.commentary.trim();
  return text === "" ? null : text;
}

export type RoundNoteRow = { round: number; text: string };

const byRound = (a: RoundNoteRow, b: RoundNoteRow) => a.round - b.round;

// The notes already saved for a mock, for the page to show. No model call. Extra, so a failed read gives [].
export async function savedRoundNotes(mockId: string): Promise<RoundNoteRow[]> {
  try {
    return await prisma.roundNote.findMany({ where: { mockId }, select: { round: true, text: true }, orderBy: { round: "asc" } });
  } catch (error) {
    console.error("could not read the round notes", error instanceof Error ? error.message : error);
    return [];
  }
}

// All the notes of a mock, after writing the ones that are missing: every round below the last one
// drafted (the recap covers the last) whose picks all have a player and that has no saved note yet.
// Null when there is no such mock. The server works out which rounds are complete from the saved
// picks, so a request that comes too early writes nothing (D63).
export async function getRoundNotes(mockId: string): Promise<RoundNoteRow[] | null> {
  const mock = await prisma.mock.findUnique({
    where: { id: mockId },
    select: {
      rounds: true,
      userTeams: true,
      mockPicks: { select: { overall: true, round: true, teamId: true, prospectId: true } },
      roundNotes: { select: { round: true, text: true } },
      trades: {
        where: { accepted: true },
        select: { atOverall: true, userTeamId: true, cpuTeamId: true, cpuReceives: true, cpuGives: true },
      },
    },
  });
  if (!mock) return null;

  const saved = new Set(mock.roundNotes.map((note) => note.round));
  const missing = Array.from({ length: mock.rounds - 1 }, (_, index) => index + 1).filter((round) => {
    const picks = mock.mockPicks.filter((pick) => pick.round === round);
    return !saved.has(round) && picks.length > 0 && picks.every((pick) => pick.prospectId !== null);
  });
  if (missing.length === 0) return [...mock.roundNotes].sort(byRound);

  // All prospects, not only active ones: a player can be hidden after being drafted (D43).
  const prospects = await prisma.prospect.findMany({ select: { id: true, name: true, position: true, boardRank: true } });

  // Two rounds can be missing at once (a long run of CPU picks can cross a round), so they are written
  // together and the wait is one 5 s limit, not two. A round the model could not write is left out.
  const written = (
    await Promise.all(
      missing.map(async (round) => {
        const text = await writeRoundNote(mockId, roundFacts(round, mock.mockPicks, prospects, mock.trades, mock.userTeams));
        return text === null ? [] : [{ round, text }];
      }),
    )
  ).flat();

  if (written.length > 0) {
    // `skipDuplicates` turns "that round already has a note" into "skip it", so when two requests write
    // the same round at once the first stays. A failed save must not lose text that already arrived:
    // it shows this once and the next load writes it again.
    await prisma.roundNote
      .createMany({ data: written.map((note) => ({ mockId, ...note })), skipDuplicates: true })
      .catch((error: unknown) => console.error("could not save the round notes", error instanceof Error ? error.message : error));
  }
  return [...mock.roundNotes, ...written].sort(byRound);
}
