import { randomInt } from "node:crypto";
import { z } from "zod";
import type { ErrorCode } from "@/lib/api/errors";
import { prisma } from "@/lib/db";
import { gradeDraft } from "@/lib/grades/grade";
import { advance, type Pick as DraftPick } from "@/lib/draft/advance";
import { DEFAULT_PICK_SETTINGS, type PickTeam } from "@/lib/draft/pick";
import { MEMORY_SIZE, type PastOffer } from "@/lib/llm/gm-memory";
import { offerMessages, type OfferWithMessage } from "@/lib/llm/offer-messages";
import { tradeReply } from "@/lib/llm/trade-reply";
import { checkPick, rejectionToError } from "@/lib/mock-pick";
import {
  applyTrade,
  findOffer,
  tradePool,
  tradeRejectionToError,
  type AcceptOfferBody,
  type TradeBody,
} from "@/lib/mock-trade";
import { getAllProspects, getProspects } from "@/lib/prospects";
import { counterOffer } from "@/lib/trades/counter";
import { cpuOffers } from "@/lib/trades/offers";
import { evaluateTrade, type TradeOffer } from "@/lib/trades/trades";

// What the user sends (D38). The seed, dates and picks are the server's job, not the user's.
export const createMockSchema = z.object({
  rounds: z.int("rounds must be a whole number").min(1, "rounds must be 1 to 3").max(3, "rounds must be 1 to 3"),
  temp: z.number("temp must be a number").min(0, "temp must be between 0 and 1").max(1, "temp must be between 0 and 1"),
  userTeams: z.array(z.string("team ids must be text")).min(1, "pick at least one team"),
});

// z.infer builds the TypeScript type from the schema, so the two can never drift apart.
export type CreateMockInput = z.infer<typeof createMockSchema>;

// A discriminated union: `ok` tells the compiler which fields exist. After `if (!result.ok)`
// it knows `result.field` is there; after the check passes it knows `result.id` is.
export type CreateMockResult = { ok: true; id: string } | { ok: false; field: string; message: string };

export async function createMock(input: CreateMockInput): Promise<CreateMockResult> {
  // Reference data: it does not change during the request, so it is read outside the transaction.
  const [teamRows, slots, futureSlots, prospects] = await Promise.all([
    prisma.team.findMany(),
    prisma.draftSlot.findMany({ orderBy: { overall: "asc" } }),
    prisma.futureSlot.findMany({ orderBy: { overall: "asc" } }),
    getProspects(),
  ]);
  // The board is the rounds the mock drafts. The later rounds stay off it but can still be traded (D54).
  const board = slots.filter((slot) => slot.round <= input.rounds);
  const offBoard = slots.filter((slot) => slot.round > input.rounds);

  // Postgres cannot check the items of a String[] (D38), so the team ids are checked here.
  const unknown = input.userTeams.find((id) => !teamRows.some((team) => team.id === id));
  if (unknown) return { ok: false, field: "userTeams", message: `unknown team: ${unknown}` };

  if (board.length === 0) throw new Error("no draft slots found; has the database been seeded?");

  // The seed is stored on the Mock so every later request rebuilds the same generator (D35).
  // Below 2**31 so it fits the Int column.
  const seed = randomInt(2 ** 31);

  const teams: Record<string, PickTeam> = Object.fromEntries(teamRows.map((team) => [team.id, team]));
  const owner = board.map((slot) => slot.teamId);
  const draft = advance([], prospects, teams, owner, input.userTeams, seed, {
    ...DEFAULT_PICK_SETTINGS,
    temperature: input.temp,
  });
  const prospectByOverall = new Map(draft.map((pick) => [pick.overall, pick.prospectId]));

  // One transaction: the Mock, every MockPick and every OffBoardPick are saved together or not at all.
  const mock = await prisma.$transaction(async (tx) => {
    const created = await tx.mock.create({
      data: {
        rounds: input.rounds,
        temp: input.temp,
        userTeams: input.userTeams,
        seed,
        orderAsOf: slots[0].asOf,
      },
    });
    await tx.mockPick.createMany({
      data: board.map((slot) => ({
        mockId: created.id,
        overall: slot.overall,
        round: slot.round,
        teamId: slot.teamId,
        prospectId: prospectByOverall.get(slot.overall) ?? null,
      })),
    });
    await tx.offBoardPick.createMany({
      data: [
        // 2027 picks in the rounds this mock does not draft: no original team is kept for them.
        ...offBoard.map((slot) => ({
          mockId: created.id,
          overall: slot.overall,
          round: slot.round,
          teamId: slot.teamId,
          originalTeamId: null,
        })),
        // 2028 and 2029 picks, copied from the template as they stand today (D55).
        ...futureSlots.map((slot) => ({
          mockId: created.id,
          overall: slot.overall,
          round: slot.round,
          teamId: slot.teamId,
          originalTeamId: slot.originalTeamId,
        })),
      ],
    });
    return created;
  });

  return { ok: true, id: mock.id };
}

// What the user sends to make a pick (D40). The mock id comes from the URL, not the body.
export const pickSchema = z.object({
  overall: z.int("overall must be a whole number").min(1, "overall must be 1 or more"),
  prospectId: z.string("prospectId must be text").min(1, "prospectId can not be empty"),
});

export type PickBody = z.infer<typeof pickSchema>;

// Everything the route needs to build an error response. `field` is only set when one input is at fault.
export type PickFailure = { status: number; code: ErrorCode; message: string; field?: string };

// `picks` is the user's pick followed by the CPU picks saved with it (D42), in draft order.
export type MakePickResult =
  | { ok: true; picks: { overall: number; prospectId: string }[] }
  | { ok: false; error: PickFailure };

// `checkPick` only looks for the prospect among the saved picks, so a made-up id passes it.
// This is the lookup rule: null means the prospect can be picked, otherwise the answer to send.
export function prospectRejection(prospect: { active: boolean } | null): PickFailure | null {
  // An unknown id and an inactive prospect get the same answer: the board only lists active players,
  // so either one means a stale or hand-made request.
  // `prospect?.active` is undefined when `prospect` is null, so one check covers both cases.
  if (prospect?.active) return null;
  return { status: 404, code: "NOT_FOUND", message: "that player is not available, choose another", field: "prospectId" };
}

// Thrown inside the transaction when another request filled a pick first. Throwing is what makes
// Prisma roll back the picks this request already wrote; the `catch` below turns it into a 409.
class AdvanceRaceError extends Error {}

// The reference data `advance` needs: the players and what each team wants. Hidden players come
// too, so one drafted earlier still fills its team's need (D43).
async function loadDraftData() {
  const [teamRows, prospects] = await Promise.all([prisma.team.findMany(), getAllProspects()]);
  const teams: Record<string, PickTeam> = Object.fromEntries(teamRows.map((team) => [team.id, team]));
  return { teams, prospects };
}

// The filled rows in the shape `advance` expects. Checking `=== null` inside the ternary lets
// TypeScript narrow `prospectId` from `string | null` to `string` in the other branch.
function toDraftPicks(rows: { overall: number; teamId: string; prospectId: string | null }[]): DraftPick[] {
  return rows.flatMap((pick) =>
    pick.prospectId === null ? [] : [{ overall: pick.overall, prospectId: pick.prospectId, team: pick.teamId }],
  );
}

// Saves the user's pick and the CPU picks that follow it in ONE transaction (D42): every pick is
// saved or none is, so a failure can never leave a CPU team on the clock. Two guards, because two
// requests can pass the first one at the same time: `checkPick` is the early, readable check; the
// conditional writes at the end are the real one (D40).
export async function makePick(mockId: string, input: PickBody): Promise<MakePickResult> {
  // Its own query on purpose: this one needs the seed, and `getMock` (which GET returns) must not carry it.
  const mock = await prisma.mock.findUnique({
    where: { id: mockId },
    select: {
      seed: true,
      temp: true,
      userTeams: true,
      mockPicks: { select: { overall: true, teamId: true, prospectId: true }, orderBy: { overall: "asc" } },
    },
  });
  if (!mock) return { ok: false, error: { status: 404, code: "NOT_FOUND", message: "no mock with that id" } };

  const check = checkPick(mock.mockPicks, mock.userTeams, input);
  if (!check.ok) return { ok: false, error: rejectionToError(check.reason) };

  const prospect = await prisma.prospect.findUnique({ where: { id: input.prospectId }, select: { active: true } });
  const problem = prospectRejection(prospect);
  if (problem) return { ok: false, error: problem };

  const { teams, prospects } = await loadDraftData();

  // The mock's own rows are the truth for who owns each pick, because trades change `teamId`.
  const owner = mock.mockPicks.map((pick) => pick.teamId);
  const saved = toDraftPicks(mock.mockPicks);
  // The user's pick goes on the end of the saved picks, so `advance` carries on from the pick after it.
  const userPick: DraftPick = { overall: input.overall, prospectId: input.prospectId, team: owner[input.overall - 1] };

  // Same seed and same temperature as `createMock`, or the CPU picks would not match the ones already saved.
  const draft = advance([...saved, userPick], prospects, teams, owner, mock.userTeams, mock.seed, {
    ...DEFAULT_PICK_SETTINGS,
    temperature: mock.temp,
  });
  // `advance` returns the saved picks first, then the new ones: the user's pick, then the CPU's.
  const fresh = draft.slice(saved.length);

  try {
    // Up to ~25 sequential writes over the network; the default 5 s limit is too close for Neon.
    await prisma.$transaction(
      async (tx) => {
        for (const pick of fresh) {
          // The row changes only if it is still empty and still owned by the same team.
          // `updateMany` does not error when nothing matches; it reports how many rows it changed.
          const { count } = await tx.mockPick.updateMany({
            where: { mockId, overall: pick.overall, teamId: pick.team, prospectId: null },
            data: { prospectId: pick.prospectId },
          });
          // 0 rows: another request filled this pick after we read the board. Same answer as a stale pick.
          if (count === 0) throw new AdvanceRaceError();
        }
        // A trade from another tab may have moved the pick the CPU run stopped at. If the next
        // empty pick is not yours, saving now would leave a CPU team on the clock.
        const next = await tx.mockPick.findFirst({
          where: { mockId, prospectId: null },
          orderBy: { overall: "asc" },
          select: { teamId: true },
        });
        if (next && !mock.userTeams.includes(next.teamId)) throw new AdvanceRaceError();
      },
      { timeout: 15_000 },
    );
  } catch (error) {
    // A lost race is a stale request (409), not an outage (503); anything else is rethrown for the route.
    if (error instanceof AdvanceRaceError) return { ok: false, error: rejectionToError("wrong_turn") };
    throw error;
  }

  // `fresh` is your pick plus the CPU picks after it, and only your pick when your next pick comes straight
  // away or yours was the last one. That needs no special case (D42): the board merges `picks` into its rows,
  // then the first empty row says whose turn it is (`userTeams` has its `teamId`), and no empty row means finished.
  return { ok: true, picks: fresh.map(({ overall, prospectId }) => ({ overall, prospectId })) };
}

export type ProposeTradeResult =
  | {
      ok: true;
      accepted: boolean;
      cpuReceives: number;
      cpuGives: number;
      // The CPU GM's words about the verdict (D48).
      gmMessage: string;
      // For a declined offer: the one extra pick of yours that would make it work, and your side of the
      // offer with it added (D56). Null when the offer was accepted or no pick would do. Not saved.
      counter: { extraPick: number; userSends: number[] } | null;
      // Every row of the mock, so the board can simply replace what it has.
      picks: { overall: number; round: number; teamId: string; prospectId: string | null }[];
      // The same for the picks off the board, because a trade can move those too (D54).
      offBoardPicks: OffBoardRow[];
    }
  | { ok: false; error: PickFailure };

// What both kinds of trade need to know about a mock.
function findMockForTrade(mockId: string) {
  return prisma.mock.findUnique({
    where: { id: mockId },
    select: {
      seed: true,
      temp: true,
      userTeams: true,
      mockPicks: { select: { overall: true, round: true, teamId: true, prospectId: true }, orderBy: { overall: "asc" } },
      offBoardPicks: {
        select: { overall: true, round: true, teamId: true, originalTeamId: true },
        orderBy: { overall: "asc" },
      },
    },
  });
}

// The type of one found mock, worked out from the query above: `ReturnType` is the promise it
// returns, `Awaited` unwraps the promise, and `NonNullable` removes the "not found" null.
type TradeMock = NonNullable<Awaited<ReturnType<typeof findMockForTrade>>>;
type BoardRow = TradeMock["mockPicks"][number];
type OffBoardRow = TradeMock["offBoardPicks"][number];

const noMock: PickFailure = { status: 404, code: "NOT_FOUND", message: "no mock with that id" };

// Trades are made while you are on the clock, so the same stale check as a pick applies.
function userPickOnClock(
  mock: TradeMock,
  overall: number,
): { ok: true; current: BoardRow } | { ok: false; error: PickFailure } {
  const current = mock.mockPicks.find((pick) => pick.prospectId === null);
  if (!current || current.overall !== overall) return { ok: false, error: rejectionToError("wrong_turn") };
  if (!mock.userTeams.includes(current.teamId)) return { ok: false, error: rejectionToError("not_your_team") };
  return { ok: true, current };
}

// Saves a judged offer: the `Trade` row and, if accepted, the moved picks and the CPU picks that
// follow, all in one transaction (D42). Returns every row of the mock (board and off-board), or null
// if another request got there first. Used for your offers (D46) and for CPU offers (D49).
async function saveTrade({
  mockId,
  mock,
  current,
  offer,
  accepted,
  cpuReceives,
  cpuGives,
}: {
  mockId: string;
  mock: TradeMock;
  current: BoardRow;
  offer: TradeOffer;
  accepted: boolean;
  cpuReceives: number;
  cpuGives: number;
}): Promise<{ picks: BoardRow[]; offBoardPicks: OffBoardRow[] } | null> {
  // Named one by one, so extra fields on `offer` (such as `overall`) are never written to the database.
  const { userTeamId, cpuTeamId, userSends, cpuSends } = offer;
  const offBoard = new Set(mock.offBoardPicks.map((pick) => pick.overall));

  let picks = mock.mockPicks;
  let fresh: DraftPick[] = [];
  if (accepted) {
    picks = applyTrade(mock.mockPicks, offer);
    const { teams, prospects } = await loadDraftData();
    const saved = toDraftPicks(picks);
    // `advance` adds nothing if you still hold the pick on the clock.
    const draft = advance(saved, prospects, teams, picks.map((pick) => pick.teamId), mock.userTeams, mock.seed, {
      ...DEFAULT_PICK_SETTINGS,
      temperature: mock.temp,
    });
    fresh = draft.slice(saved.length);
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        // Writes the current row without changing it. That locks it until the transaction ends, so a
        // pick made at the same moment has to wait, and fails if it is already filled.
        const lock = await tx.mockPick.updateMany({
          where: { mockId, overall: current.overall, teamId: current.teamId, prospectId: null },
          data: { prospectId: null },
        });
        if (lock.count === 0) throw new AdvanceRaceError();

        if (accepted) {
          const moves = [
            ...userSends.map((overall) => ({ overall, from: userTeamId, to: cpuTeamId })),
            ...cpuSends.map((overall) => ({ overall, from: cpuTeamId, to: userTeamId })),
          ];
          for (const { overall, from, to } of moves) {
            // A pick lives in exactly one table. Off-board picks are never used, so unlike a board
            // pick there is no `prospectId: null` to check; the owner check is the guard.
            const { count } = offBoard.has(overall)
              ? await tx.offBoardPick.updateMany({ where: { mockId, overall, teamId: from }, data: { teamId: to } })
              : await tx.mockPick.updateMany({
                  where: { mockId, overall, teamId: from, prospectId: null },
                  data: { teamId: to },
                });
            if (count === 0) throw new AdvanceRaceError();
          }
          for (const pick of fresh) {
            const { count } = await tx.mockPick.updateMany({
              where: { mockId, overall: pick.overall, teamId: pick.team, prospectId: null },
              data: { prospectId: pick.prospectId },
            });
            if (count === 0) throw new AdvanceRaceError();
          }
        }

        await tx.trade.create({
          data: {
            mockId,
            atOverall: current.overall,
            userTeamId,
            cpuTeamId,
            userSends,
            cpuSends,
            cpuReceives,
            cpuGives,
            accepted,
          },
        });
      },
      { timeout: 15_000 },
    );
  } catch (error) {
    if (error instanceof AdvanceRaceError) return null;
    throw error;
  }

  const filled = new Map(fresh.map((pick) => [pick.overall, pick.prospectId]));
  return {
    picks: picks.map((pick) => ({ ...pick, prospectId: filled.get(pick.overall) ?? pick.prospectId })),
    offBoardPicks: accepted ? applyTrade(mock.offBoardPicks, offer) : mock.offBoardPicks,
  };
}

// What this CPU team remembers of your earlier offers in this mock: the last few `Trade` rows with it (D61).
// Memory is extra, so a failed read gives [] and the reply is written without it; it must never stop a trade.
async function pastOffers(mockId: string, cpuTeamId: string): Promise<PastOffer[]> {
  try {
    // "desc" + `take` is the cheap way to get the LAST rows, but it returns them newest first.
    const rows = await prisma.trade.findMany({
      where: { mockId, cpuTeamId },
      orderBy: { createdAt: "desc" },
      take: MEMORY_SIZE,
      select: { accepted: true, cpuReceives: true, cpuGives: true },
    });
    // `gmMemory` expects oldest first, so flip them back. Forgetting this would not fail anything: the
    // GM would just be told the wrong order.
    return rows.reverse();
  } catch (error) {
    console.error("could not read the earlier offers", error instanceof Error ? error.message : error);
    return [];
  }
}

// Judges your trade offer and, if the CPU team accepts, moves the picks (D46).
export async function proposeTrade(mockId: string, input: TradeBody): Promise<ProposeTradeResult> {
  const mock = await findMockForTrade(mockId);
  if (!mock) return { ok: false, error: noMock };

  const turn = userPickOnClock(mock, input.overall);
  if (!turn.ok) return turn;

  const cpuTeam = await prisma.team.findUnique({ where: { id: input.cpuTeamId }, select: { persona: true } });
  if (!cpuTeam) {
    return { ok: false, error: { status: 404, code: "NOT_FOUND", message: "no team with that id", field: "cpuTeamId" } };
  }

  const pool = tradePool(mock.mockPicks, mock.offBoardPicks);
  const result = evaluateTrade(pool, mock.userTeams, cpuTeam.persona, input);
  if (!result.ok) return { ok: false, error: tradeRejectionToError(result.reason) };
  const { accepted, cpuReceives, cpuGives } = result;
  // Only a declined offer gets a counter. It is worked out here, before anything is saved, from the same
  // pool the verdict used. Nothing about it is stored: if you accept it, it comes back as a new offer
  // and is judged and saved like any other (D56).
  const counter = accepted ? null : counterOffer(pool, mock.userTeams, cpuTeam.persona, input);
  // Read before `saveTrade`, or this offer would already be a row and the GM would "remember" it (D61).
  const history = await pastOffers(mockId, input.cpuTeamId);

  const saved = await saveTrade({
    mockId,
    mock,
    current: turn.current,
    offer: input,
    accepted,
    cpuReceives,
    cpuGives,
  });
  if (!saved) return { ok: false, error: rejectionToError("wrong_turn") };

  // After the transaction on purpose: a slow model must not hold the row lock. The trade is saved
  // by now, which is why nothing below may throw (D48).
  const gmMessage = await tradeReply({
    ...input,
    mockId,
    persona: cpuTeam.persona,
    accepted,
    cpuReceives,
    cpuGives,
    counterPick: counter?.extraPick,
    history,
  });

  return {
    ok: true,
    accepted,
    cpuReceives,
    cpuGives,
    gmMessage,
    counter: counter && { extraPick: counter.extraPick, userSends: counter.offer.userSends },
    ...saved,
  };
}

// The CPU offers for the pick you are on the clock with, worked out on each request (D49).
// `overall` says which pick they are for; the list is empty when nobody calls or it is not your turn.
export async function getOffers(
  mockId: string,
): Promise<{ ok: true; overall: number | null; offers: OfferWithMessage[] } | { ok: false; error: PickFailure }> {
  const mock = await findMockForTrade(mockId);
  if (!mock) return { ok: false, error: noMock };

  const { teams, prospects } = await loadDraftData();
  const current = mock.mockPicks.find((pick) => pick.prospectId === null);
  return {
    ok: true,
    overall: current?.overall ?? null,
    offers: await offerMessages(
      mockId,
      cpuOffers(mock.mockPicks, mock.offBoardPicks, mock.userTeams, teams, prospects),
      teams,
    ),
  };
}

// Accepts a CPU offer. It is not judged by `evaluateTrade`: the offer is the CPU team's own, and the
// server works it out again rather than trusting the request (D49).
export async function acceptOffer(
  mockId: string,
  input: AcceptOfferBody,
): Promise<{ ok: true; picks: BoardRow[]; offBoardPicks: OffBoardRow[] } | { ok: false; error: PickFailure }> {
  const mock = await findMockForTrade(mockId);
  if (!mock) return { ok: false, error: noMock };

  const turn = userPickOnClock(mock, input.overall);
  if (!turn.ok) return turn;

  const { teams, prospects } = await loadDraftData();
  const offer = findOffer(cpuOffers(mock.mockPicks, mock.offBoardPicks, mock.userTeams, teams, prospects), input);
  if (!offer) {
    return { ok: false, error: { status: 409, code: "CONFLICT", message: "that offer is no longer on the table" } };
  }

  const saved = await saveTrade({
    mockId,
    mock,
    current: turn.current,
    offer,
    accepted: true,
    cpuReceives: offer.cpuReceives,
    cpuGives: offer.cpuGives,
  });
  if (!saved) return { ok: false, error: rejectionToError("wrong_turn") };

  return { ok: true, ...saved };
}

// Grades for a finished draft, worked out on each view and not saved (D47). Null while any pick is empty.
export async function getGrades(mockId: string) {
  const mock = await prisma.mock.findUnique({
    where: { id: mockId },
    select: {
      mockPicks: { select: { overall: true, teamId: true, prospectId: true } },
      // Who holds each future pick now and who started with it (D58). Mocks made before D55 have none.
      offBoardPicks: { select: { overall: true, teamId: true, originalTeamId: true } },
      trades: {
        where: { accepted: true },
        select: { userTeamId: true, cpuTeamId: true, cpuReceives: true, cpuGives: true },
      },
    },
  });
  if (!mock || mock.mockPicks.some((pick) => pick.prospectId === null)) return null;

  // All prospects, not only active ones: a player can be hidden after being drafted (D43).
  const [teams, prospects] = await Promise.all([
    prisma.team.findMany({ select: { id: true, needs: true } }),
    prisma.prospect.findMany({ select: { id: true, boardRank: true, position: true } }),
  ]);
  return gradeDraft(mock.mockPicks, teams, prospects, mock.trades, mock.offBoardPicks);
}

// The mock and its picks in draft order, or null if the id does not exist. `select` lists the
// fields to return, so the seed (D38) and the database's other columns never leave the server.
// The current pick is not stored (D38): it is the first pick whose prospectId is null.
export async function getMock(id: string) {
  return prisma.mock.findUnique({
    where: { id },
    select: {
      id: true,
      createdAt: true,
      rounds: true,
      temp: true,
      userTeams: true,
      orderAsOf: true,
      mockPicks: {
        select: { overall: true, round: true, teamId: true, prospectId: true },
        orderBy: { overall: "asc" },
      },
      // Picks that are not on the board but can be traded: later 2027 rounds and future years (D54, D55).
      offBoardPicks: {
        select: { overall: true, round: true, teamId: true, originalTeamId: true },
        orderBy: { overall: "asc" },
      },
    },
  });
}
