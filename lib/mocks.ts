import { randomInt } from "node:crypto";
import { z } from "zod";
import type { ErrorCode } from "@/lib/api/errors";
import { prisma } from "@/lib/db";
import { advance, type Pick as DraftPick } from "@/lib/draft/advance";
import { DEFAULT_PICK_SETTINGS, type PickTeam } from "@/lib/draft/pick";
import { checkPick, rejectionToError } from "@/lib/mock-pick";
import { getProspects } from "@/lib/prospects";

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
  const [teamRows, slots, prospects] = await Promise.all([
    prisma.team.findMany(),
    prisma.draftSlot.findMany({ where: { round: { lte: input.rounds } }, orderBy: { overall: "asc" } }),
    getProspects(),
  ]);

  // Postgres cannot check the items of a String[] (D38), so the team ids are checked here.
  const unknown = input.userTeams.find((id) => !teamRows.some((team) => team.id === id));
  if (unknown) return { ok: false, field: "userTeams", message: `unknown team: ${unknown}` };

  if (slots.length === 0) throw new Error("no draft slots found; has the database been seeded?");

  // The seed is stored on the Mock so every later request rebuilds the same generator (D35).
  // Below 2**31 so it fits the Int column.
  const seed = randomInt(2 ** 31);

  const teams: Record<string, PickTeam> = Object.fromEntries(teamRows.map((team) => [team.id, team]));
  const owner = slots.map((slot) => slot.teamId);
  const draft = advance([], prospects, teams, owner, input.userTeams, seed, {
    ...DEFAULT_PICK_SETTINGS,
    temperature: input.temp,
  });
  const prospectByOverall = new Map(draft.map((pick) => [pick.overall, pick.prospectId]));

  // One transaction: the Mock and every MockPick are saved together or not at all.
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
      data: slots.map((slot) => ({
        mockId: created.id,
        overall: slot.overall,
        round: slot.round,
        teamId: slot.teamId,
        prospectId: prospectByOverall.get(slot.overall) ?? null,
      })),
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

export type MakePickResult = { ok: true; overall: number; prospectId: string } | { ok: false; error: PickFailure };

// `checkPick` only looks for the prospect among the saved picks, so a made-up id passes it.
// This is the lookup rule: null means the prospect can be picked, otherwise the answer to send.
export function prospectRejection(prospect: { active: boolean } | null): PickFailure | null {
  // TODO(human): `prospect` is null when no prospect has that id. Decide what that answers (D40 so far
  // leans to 404 NOT_FOUND with field "prospectId"), and whether an inactive prospect (`active` false)
  // gets the same answer or its own message. Return null when the prospect is fine.
  // `prospect?.active` is undefined when `prospect` is null, so one check covers both cases.
  if (prospect?.active) return null;
  return { status: 404, code: "NOT_FOUND", message: "that player is not available, choose another", field: "prospectId" };
}

// Saves the user's pick. Two guards, because two requests can pass the first one at the same time:
// `checkPick` is the early, readable check; the conditional write at the end is the real one (D40).
export async function makePick(mockId: string, input: PickBody): Promise<MakePickResult> {
  const mock = await getMock(mockId);
  if (!mock) return { ok: false, error: { status: 404, code: "NOT_FOUND", message: "no mock with that id" } };

  const check = checkPick(mock.mockPicks, mock.userTeams, input);
  if (!check.ok) return { ok: false, error: rejectionToError(check.reason) };

  const prospect = await prisma.prospect.findUnique({ where: { id: input.prospectId }, select: { active: true } });
  const problem = prospectRejection(prospect);
  if (problem) return { ok: false, error: problem };

  // One statement, so the database decides atomically: the row changes only if it is still empty.
  // `updateMany` does not error when nothing matches; it reports how many rows it changed.
  const { count } = await prisma.mockPick.updateMany({
    where: { mockId, overall: input.overall, prospectId: null },
    data: { prospectId: input.prospectId },
  });
  // 0 rows: another request filled this pick after we read the board. Same answer as a stale pick.
  if (count === 0) return { ok: false, error: rejectionToError("wrong_turn") };

  return { ok: true, overall: input.overall, prospectId: input.prospectId };
}

// Why `advanceMock` has nothing to do (D40). Both are 409: the request is fine, the draft's state says no.
export type NothingToAdvance = "your_turn" | "draft_over";

export function nothingToAdvance(reason: NothingToAdvance): PickFailure {
  // No `default`, as in `rejectionToError`: a new reason that is not handled here is a compile error.
  switch (reason) {
    case "your_turn":
      return { status: 409, code: "CONFLICT", message: "it is your turn, pick a player" };
    case "draft_over":
      return { status: 409, code: "CONFLICT", message: "the draft is over, there are no more picks to make" };
  }
}

// Thrown inside the transaction when another request filled a pick first. Throwing is what makes
// Prisma roll back the picks this request already wrote; the `catch` below turns it into a 409.
class AdvanceRaceError extends Error {}

export type AdvanceResult =
  | { ok: true; picks: { overall: number; prospectId: string }[] }
  | { ok: false; error: PickFailure };

// Runs the CPU picks from where the saved picks stop until a user team is on the clock (D40).
export async function advanceMock(mockId: string): Promise<AdvanceResult> {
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

  const [teamRows, prospects] = await Promise.all([prisma.team.findMany(), getProspects()]);
  const teams: Record<string, PickTeam> = Object.fromEntries(teamRows.map((team) => [team.id, team]));

  // The mock's own rows are the truth for who owns each pick (trades will change `teamId` later).
  const owner = mock.mockPicks.map((pick) => pick.teamId);
  // The saved picks in the shape `advance` expects. Checking `=== null` inside the ternary lets
  // TypeScript narrow `prospectId` from `string | null` to `string` in the other branch.
  const saved: DraftPick[] = mock.mockPicks.flatMap((pick) =>
    pick.prospectId === null ? [] : [{ overall: pick.overall, prospectId: pick.prospectId, team: pick.teamId }],
  );

  // Same seed and same temperature as `createMock`, or the CPU picks would not match the ones already saved.
  const draft = advance(saved, prospects, teams, owner, mock.userTeams, mock.seed, {
    ...DEFAULT_PICK_SETTINGS,
    temperature: mock.temp,
  });
  // `advance` returns the saved picks first, then the new ones.
  const fresh = draft.slice(saved.length);

  if (fresh.length === 0) {
    return { ok: false, error: nothingToAdvance(saved.length === owner.length ? "draft_over" : "your_turn") };
  }

  try {
    // Up to ~25 sequential writes over the network; the default 5 s limit is too close for Neon.
    await prisma.$transaction(
      async (tx) => {
        for (const pick of fresh) {
          // Same conditional write as `makePick`: the row changes only if it is still empty.
          const { count } = await tx.mockPick.updateMany({
            where: { mockId, overall: pick.overall, prospectId: null },
            data: { prospectId: pick.prospectId },
          });
          if (count === 0) throw new AdvanceRaceError();
        }
      },
      { timeout: 15_000 },
    );
  } catch (error) {
    // A lost race is a stale request (409), not an outage (503); anything else is rethrown for the route.
    if (error instanceof AdvanceRaceError) return { ok: false, error: rejectionToError("wrong_turn") };
    throw error;
  }

  return { ok: true, picks: fresh.map(({ overall, prospectId }) => ({ overall, prospectId })) };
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
    },
  });
}
