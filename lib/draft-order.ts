import { prisma } from "@/lib/db";

// Reads the pick order, first pick first. `overall` is the primary key, so ordering by it
// gives picks 1 to 257 (all seven rounds) in draft order. Each row holds only the team that owns the pick now.
export async function getDraftOrder() {
  return prisma.draftSlot.findMany({
    orderBy: { overall: "asc" },
  });
}
