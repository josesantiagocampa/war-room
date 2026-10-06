import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// `next dev` re-runs modules on every hot reload. A plain `new PrismaClient()` here would
// open a fresh set of database connections each time, until Postgres runs out of them.
// `globalThis` survives reloads, so we park the one instance there and reuse it.
// (`as unknown as {...}` is a TypeScript cast: it tells the compiler to treat `globalThis`
// as having an optional `prisma` field, which it doesn't know about by default.)
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// The running app uses the pooled URL; the CLI uses the direct one (see prisma.config.ts).
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
