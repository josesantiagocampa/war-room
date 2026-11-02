import { randomInt } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { advance } from "@/lib/draft/advance";
import { DEFAULT_PICK_SETTINGS, type PickTeam } from "@/lib/draft/pick";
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
