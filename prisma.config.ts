import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma's CLI doesn't load env files on its own, and `dotenv/config` only reads `.env`.
// Next.js reads `.env.local` itself, so we point dotenv at that same file.
config({ path: ".env.local" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // `npx prisma db seed` runs this command. tsx runs a TypeScript file directly.
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL_UNPOOLED"],
  },
});
