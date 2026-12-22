// Loads data/*.csv into the database. The CSVs are the source of truth:
// edit a CSV, re-run `npx prisma db seed`, and the database follows. Safe to run repeatedly
// (upserts). Teams and prospects are never deleted, so old mocks keep their rows (D28); draft
// slots that left the CSV are deleted (D50).
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient } from "../generated/prisma/client";
import { Persona, Position } from "../generated/prisma/enums";

// This is a one-off script like the Prisma CLI, so it uses the direct (unpooled) URL (D17).
// lib/db.ts is for the running app and also carries the hot-reload `globalThis` trick we don't need here.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL_UNPOOLED }),
});

// --- Row shapes -------------------------------------------------------------------------
// Everything in a CSV is a string. Each schema says what a valid row looks like and converts
// the strings into real types. `z.enum(Position)` accepts only the values of the Prisma enum,
// so a typo like "DT" fails here with a readable message instead of at the database.

const prospectRow = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  position: z.enum(Position),
  school: z.string().min(1),
  boardRank: z.coerce.number().int().positive(),
  heightIn: z.coerce.number().int().positive(),
  weightLb: z.coerce.number().int().positive(),
  // z.coerce.boolean() would turn the string "false" into true, so accept exactly two words.
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});

const teamRow = z
  .object({
    id: z.string().min(1),
    persona: z.enum(Persona),
    need1: z.enum(Position),
    need2: z.enum(Position),
    need3: z.enum(Position),
  })
  // Order is priority (D30), so the list is built in column order.
  .transform(({ need1, need2, need3, ...rest }) => ({ ...rest, needs: [need1, need2, need3] }));

const slotRow = z.object({
  overall: z.coerce.number().int().positive(),
  team: z.string().min(1),
  // "2026-10-26" becomes midnight UTC of that day.
  asOf: z.iso.date().transform((s) => new Date(s)),
});

// `z.infer` turns a schema into the TypeScript type of its parsed output, so the types below
// can't drift away from the schemas above.
type ProspectRow = z.infer<typeof prospectRow>;
type TeamRow = z.infer<typeof teamRow>;
type SlotRow = z.infer<typeof slotRow>;

// The CSV has no round column (D24); the round follows from the pick number. Each entry is the
// last pick of that round in the 2027 order (round 1 ends at 32, round 7 at 257). Compensatory
// picks can move these numbers, so the check in validateData stops a mismatch from slipping by.
const ROUND_ENDS = [32, 64, 100, 137, 180, 221, 257];

function roundOf(overall: number): number {
  const index = ROUND_ENDS.findIndex((end) => overall <= end);
  if (index === -1) throw new Error(`draft-order.csv: pick ${overall} is past the last round.`);
  return index + 1;
}

// --- Reading ----------------------------------------------------------------------------

// Reads one CSV and checks every row. Collects ALL bad rows before throwing, so you can fix a
// whole file in one pass. Line numbers are file lines (the header is line 1).
function loadCsv<T>(file: string, schema: z.ZodType<T>): T[] {
  const records: unknown[] = parse(readFileSync(`data/${file}`, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const rows: T[] = [];
  const problems: string[] = [];
  records.forEach((record, i) => {
    const result = schema.safeParse(record);
    if (result.success) {
      rows.push(result.data);
    } else {
      const why = result.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ");
      problems.push(`data/${file} line ${i + 2}: ${why}`);
    }
  });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return rows;
}

// --- Whole-dataset checks ---------------------------------------------------------------

// TODO(human): Zod above only checks one row at a time, and Postgres only enforces its own
// rules (primary keys, foreign keys, enum values). Neither can see mistakes that are only
// visible across the whole dataset. Add the checks you want here, and `throw new Error(...)`
// with a message that names the file and the row so you can find it in your hand-typed CSV.
// Think about: what does a team's `needs` list promise that the schema cannot enforce (D30)?
// What must be true of the pick numbers and the `asOf` dates in draft-order.csv? Of the board
// ranks? Of the `team` values, which the foreign key would only catch halfway through writing?
function assertUnique<T>(items: T[], key: (item: T) => string | number, file: string): void {
  const set = new Set<string | number>();
  for (const item of items) {
    const id = key(item);
    if (set.has(id)) {
      throw new Error(`${file}: duplicate id ${id}.`);
    }
    set.add(id);
  }
}

function validateData(teams: TeamRow[], prospects: ProspectRow[], slots: SlotRow[]): void {
  for (const team of teams) {
    if (new Set(team.needs).size !== team.needs.length) {
      throw new Error(`teams.csv: ${team.id} has duplicated needs.`);
    }
  }

  assertUnique(teams, (t) => t.id, "teams.csv");
  assertUnique(prospects, (p) => p.id, "prospects.csv");
  assertUnique(slots, (s) => s.overall, "draft-order.csv");

  // Unique numbers plus "the count equals the last number" means no gaps: 1 to 257 exactly.
  const lastPick = ROUND_ENDS[ROUND_ENDS.length - 1];
  if (slots.length !== lastPick || Math.max(...slots.map((s) => s.overall)) !== lastPick) {
    throw new Error(`draft-order.csv: expected picks 1 to ${lastPick}, found ${slots.length} rows.`);
  }

  // The foreign key would also catch an unknown team, but only halfway through writing.
  const teamIds = new Set(teams.map((t) => t.id));
  for (const slot of slots) {
    if (!teamIds.has(slot.team)) {
      throw new Error(`draft-order.csv: pick ${slot.overall} has unknown team ${slot.team}.`);
    }
  }
}

// --- Writing ----------------------------------------------------------------------------

async function main() {
  const teams = loadCsv("teams.csv", teamRow);
  const prospects = loadCsv("prospects.csv", prospectRow);
  const slots = loadCsv("draft-order.csv", slotRow);

  validateData(teams, prospects, slots);

  // One transaction: either every row is written or none is. Teams first, because draft slots
  // point at them (foreign key). Upsert = create the row if missing, otherwise update it.
  // Prisma gives a transaction 5 seconds by default; ~280 round trips to Neon take longer, so
  // we raise the limit. `tx` is the same client, but every call on it joins this transaction.
  await prisma.$transaction(
    async (tx) => {
      for (const t of teams) {
        await tx.team.upsert({
          where: { id: t.id },
          update: { persona: t.persona, needs: t.needs },
          create: t,
        });
      }
      for (const p of prospects) {
        await tx.prospect.upsert({ where: { id: p.id }, update: p, create: p });
      }
      for (const s of slots) {
        const data = { round: roundOf(s.overall), teamId: s.team, asOf: s.asOf };
        await tx.draftSlot.upsert({
          where: { overall: s.overall },
          update: data,
          create: { overall: s.overall, ...data },
        });
      }
      // The order changes until the draft, and a slot left behind would still be drafted. Nothing
      // points at a slot, because each mock copies its own picks (D50).
      await tx.draftSlot.deleteMany({ where: { overall: { notIn: slots.map((s) => s.overall) } } });
    },
    { timeout: 120_000 },
  );

  console.log(
    `Seeded ${teams.length} teams, ${prospects.length} prospects, ${slots.length} draft slots.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
