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

// Every prospect, hidden ones included: a saved mock may have drafted a player who was hidden
// later, and it still needs their name (D43). Callers check `active` before offering a player.
export async function getAllProspects() {
  return prisma.prospect.findMany({ orderBy: { boardRank: "asc" } });
}
