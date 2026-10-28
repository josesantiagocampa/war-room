import { prisma } from "@/lib/db";

// Reads the draft board, best prospect first. The return type is inferred from the query,
// so callers get an array of Prospect rows with no hand-written type.
// `active: true` hides withdrawn players (D28: prospects are never deleted, only flagged).
export async function getProspects() {
  return prisma.prospect.findMany({
    where: { active: true },
    orderBy: { boardRank: "asc" },
  });
}
