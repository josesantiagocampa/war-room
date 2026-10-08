# Decisions

One entry per real design decision. Newest at the top. Copy the template for each new one.

## Template

### D#. Short title
- **Date / week:** YYYY-MM-DD, Week N
- **Question:** What had to be decided?
- **Chose:** What we went with.
- **Options considered:** Alternatives, and why each lost.
- **Why:** The reasoning, in Jose's words.
- **Revisit if:** What would make us change this.

---

## Decided

### D20. Tooling baseline: Vitest in a separate `tests/` folder, `typecheck` and `test` scripts, CI order
- **Date / week:** 2026-10-07, Week 1 (task 1)
- **Question:** Where do tests live, what do the `typecheck` and `test` scripts run, and where do they go in CI?
- **Chose:** `typecheck` is `next typegen && tsc --noEmit` (amended after the first CI run failed with `Cannot find name 'LayoutProps'`: Next generates that type into gitignored `.next/types`, which a fresh CI checkout doesn't have; Jose picked putting `typegen` in the script over a separate CI step, for "less remembering and more automation") and `test` is `vitest run` (not bare `vitest`, which watches forever). Tests live in a top-level `tests/` folder, named `*.test.ts`. `vitest.config.ts` maps the `@` alias to the project root with Vitest's built-in `resolve.alias`. The one trivial test imports `add` through `@/lib/example` to prove the alias works. CI order is lint, typecheck, test, build. `@types/node` moved from ^20 to ^24.
- **Options considered:** Colocated tests (`lib/draft/rng.test.ts` next to `rng.ts`), which Claude said is slightly more common in React projects. A `vite-tsconfig-paths` plugin for the alias (rejected: no new libraries without asking, and it is one line). A create/read/update/delete test as the first test (Jose's first idea; it is an integration test that needs the database, so it comes later with the endpoints). `--force` on the install (rejected in favor of fixing the version).
- **Why:** Jose: typecheck before test. He chose the separate folder after asking what is more common; no reason beyond that was stated. The `@` alias is a shortcut for the project path, so imports stay short. The lint-first, build-last placement (fast checks before the slow build), the built-in alias and the `@types/node` bump were Claude's proposals, accepted without objection. The bump was needed because Vitest 5 would not install with ^20; local Node and CI are both Node 24.
- **Revisit if:** The `tests/` folder drifts from the `lib/` structure, or we add component tests and want them colocated. Also if the alias changes: it now lives in both `tsconfig.json` and `vitest.config.ts` and must stay in sync.

### D19. CI: GitHub Actions runs lint and build on push and PR to master, no secrets
- **Date / week:** 2026-10-07, Weekend 0
- **Question:** When does CI run, what does it run, and does it need any secrets?
- **Chose:** `.github/workflows/ci.yml` runs on every push to `master` and every pull request aimed at `master`. One job on `ubuntu-latest`: checkout, Node 24 with npm cache, `npm ci`, `npm run lint`, `npm run build`. No secrets and no `DATABASE_URL`. No `typecheck` or `test` step yet (they arrive in Week 1, task 1); `next build` already type-checks.
- **Options considered:** Push only, or PR only (Jose chose both; the difference between them was explained: a push check runs after the code is on `master`, a PR check before the merge). Giving CI a database secret: Jose first predicted the build needed the URL, then a local run without `.env.local` showed that `prisma generate` and `next build` both pass without it.
- **Why:** Jose: steps run in order and a failed step stops the rest, so a broken check blocks the build; pinned versions avoid "works on my machine" (the lockfile and `npm ci` do this); there are no tests yet, so none run. Node 24 and the npm cache were Claude's proposals, accepted; Jose gave no separate reason for them. Vercel's Node version has not been checked.
- **Revisit if:** A page queries the database during `next build` (likely Task 6), which would need a database URL in CI or a dynamic page. Also when `typecheck` and `test` scripts exist (Week 1, task 1). Done: see D20, which adds both steps.

### D18. Health route failure response: 503, generic body, server-side log
- **Date / week:** 2026-10-07, Weekend 0
- **Question:** What should `GET /api/health` return when the database can't be reached?
- **Chose:** Status `503` with the body `{ ok: false }`, and `console.error("db currently unavailable", error)` on the server. No error details in the response.
- **Options considered:** `500` (generic server error); a descriptive `message` in the body.
- **Why:** Jose: 503 means temporarily unavailable, and an unreachable database is a dependency being down, not a bug in our code. Claude added that 500 isn't strictly "permanent"; the difference is what the server tells the caller (and monitors).
- **Revisit if:** Sentry is added (errors should go there too), or a monitor needs a different status.

### D17. Local env file and the Prisma CLI's database URL
- **Date / week:** 2026-10-06, Weekend 0
- **Question:** Which env file holds local secrets, and which connection string does the Prisma CLI use?
- **Chose:** Local variables live in `.env.local` (gitignored). `prisma.config.ts` loads that file with `dotenv` and sets the CLI's `datasource.url` to `DATABASE_URL_UNPOOLED` (the direct Neon connection). The running app will use the pooled `DATABASE_URL` through the driver adapter (client file, step B).
- **Options considered:** A single `.env` file (Prisma's default). Pooled `DATABASE_URL` for the CLI, which Jose first picked; Prisma's docs say the CLI should use the direct connection.
- **Why:** Jose: `.env.local` is the name the Vercel quickstart uses. For the CLI, the direct string is for configuring the database (creating and editing tables). He first thought of the pooled URL as the default for Prisma and needed the CLI vs. runtime split explained.
- **Revisit if:** Migrations fail, or we stop using the Vercel integration's variables.

### D16. Prisma version: 7 (stable), not 8 (release candidate)
- **Date / week:** 2026-10-05, Weekend 0
- **Question:** Which Prisma line to install? On 2026-10-05 npm's `prisma` "latest" was 8.0.0-rc.20 (new `contract.prisma` setup), while 7.10.0 was the stable line.
- **Chose:** Prisma 7, installed with an explicit version.
- **Options considered:** Prisma 8 release candidate. Jose did not compare other ORMs this time (Drizzle and raw SQL were covered in D3).
- **Why:** Jose: "more stable for now."
- **Revisit if:** Prisma 8 reaches a stable release and the migration looks cheap, or Prisma 7 blocks something we need.

### D15. Package manager: npm
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** npm or pnpm?
- **Chose:** npm, which the project already uses (`package-lock.json`).
- **Options considered:** pnpm (faster installs, less disk, stricter about undeclared dependencies). Jose had read about it but didn't weigh it himself.
- **Why:** Jose accepted Claude's recommendation: the two behave the same for a project this size, and switching would mean changing the lockfile, docs and CI. Jose gave no reason of his own.
- **Revisit if:** Installs become slow, or we move to a monorepo.

### D14. Deployment: Vercel's GitHub integration, no Docker
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** How does the app get deployed, and do we need Docker?
- **Chose:** Connect Vercel to the GitHub repo. Vercel builds with `next build` and publishes `master` on each push. No Docker.
- **Options considered:** Docker on a container host. Jose asked whether Docker was part of the plan; it is not, because Vercel builds Next.js itself.
- **Why:** Jose's reasoning: Vercel should have the latest `master`, and a push is the trigger. He did not state a reason against Docker. Claude's explanation, which Jose accepted: Vercel avoids managing servers and images, at the cost of runtime control.
- **Revisit if:** We need something Vercel's serverless functions can't do, such as a long-running process.

### D13. Weekend 0 order: Vercel first, then Neon
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** In what order do we do the setup items?
- **Chose:** Vercel hello-world deploy first, then Neon and Prisma.
- **Options considered:** Not weighed against other orders. GitHub Actions' place in the order was not discussed.
- **Why:** Jose's reasoning: Vercel is where the app is exposed to the world, and Neon connects to Vercel, so it is the next logical step.
- **Revisit if:** The Vercel deploy shows Neon needs to come first.

### D12. LLM provider: Anthropic
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Which provider for the GM messages and grade explanations?
- **Chose:** Anthropic, using one of its small, cheap models. The specific model is not chosen yet.
- **Options considered:** OpenAI. Jose did not compare prices.
- **Why:** Jose uses Anthropic more, and he expects the price difference to be pennies at this scale (not verified). All model calls go through `lib/llm/client.ts`, so switching providers later would touch one file.
- **Revisit if:** The pricing check shows a real cost difference, or structured JSON output proves unreliable.

### D11. Error tracking: Sentry
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Use Sentry alongside Vercel's logs?
- **Chose:** Sentry, on its free tier.
- **Options considered:** Vercel logs alone.
- **Why:** Jose sees Sentry as complementing Vercel logs, and there's no real downside to having both.
- **Revisit if:** Setup costs more time than it saves, or the free tier limits get in the way.

### D10. End-to-end testing: Playwright
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Add browser-driven end-to-end tests?
- **Chose:** Playwright, for 1 or 2 full-flow tests.
- **Options considered:** Vitest tests only.
- **Why:** Jose likes having complete runs checked every once in a while, and there's no real downside to having both.
- **Revisit if:** The tests become flaky or slow CI.

### D9. Hard cap on LLM spending
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** How much can the LLM feature cost per month?
- **Chose:** A hard monthly cap between $1 and $5. The exact number is not set yet. How it is enforced is still to be decided (SPEC.md proposes a daily cap on AI calls that falls back to deterministic picks and template messages).
- **Options considered:** No cap; not considered.
- **Why:** Jose is worried about a huge bill on a personal project.
- **Revisit if:** Real usage shows the cap is too low to be useful, or too high to feel safe.

### D8. Unit testing: Vitest
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Which test runner for the draft engine and trade math?
- **Chose:** Vitest.
- **Options considered:** None weighed.
- **Why:** Jose's read is that Vitest is the norm, and it works like pytest, which he knows. It also suits SPEC.md's plan to test pure functions.
- **Revisit if:** Not set yet.

### D7. Auth library: Auth.js
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Which library handles sign-in?
- **Chose:** Auth.js, pending a check of its current status in its docs.
- **Options considered:** Hosted services such as Clerk, and newer libraries. Neither was weighed in depth.
- **Why:** It is free, which Jose says is the most important factor for a personal project. It also keeps users in our own database and avoids hand-rolling security.
- **Revisit if:** The status check shows Auth.js is poorly maintained or has changed significantly.

### D6. Validation: Zod
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** How to validate request bodies and LLM output at runtime?
- **Chose:** Zod.
- **Options considered:** Valibot and Yup were named. Not weighed in depth.
- **Why:** It fits with the rest of the stack, which Jose counts as a valid reason, and it checks the shape of untrusted data (request bodies and LLM output) at runtime, which TypeScript types alone cannot do.
- **Revisit if:** Not set yet.

### D5. Framework: Next.js (App Router)
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Which framework for the React app?
- **Chose:** Next.js.
- **Options considered:** React with Vite plus a separate Node server (Jose had not heard of Vite before). It would mean two deployments and no server-rendered pages.
- **Why:** Jose has read that Next.js is the standard, and agreed with two project-specific reasons: the share page needs server-rendered HTML for link previews, and frontend and REST route handlers live in one deploy on Vercel.
- **Revisit if:** Server vs. client components slow Week 1 badly.

### D4. UI components: shadcn/ui on top of Tailwind
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Use shadcn/ui components, or Tailwind only with hand-built components?
- **Chose:** shadcn/ui (with Tailwind).
- **Options considered:** Tailwind only. Jose was torn mainly because of how much CSS he would need to learn.
- **Why:** Jose's read is that shadcn is a common standard with Tailwind (not independently verified). He accepts that it is relatively new and may change, because the project still uses Tailwind underneath, so shadcn can be dropped if it becomes a problem.
- **Revisit if:** shadcn's components or CLI change in ways that cause real friction.

### D3. Database access: Prisma
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** How should the app talk to Postgres?
- **Chose:** Prisma.
- **Options considered:** Raw SQL (Jose was tempted for practice) and Drizzle (discussed, not weighed in depth).
- **Why:** Jose's read is that Prisma is the more standard choice (not independently verified). He accepts that it is relatively new and may change, because raw SQL stays available as a fallback for very specific queries.
- **Revisit if:** Prisma blocks a query we need, or its migrations or generated client cause real friction.

### D2. Database host: Neon
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Which hosted Postgres to use?
- **Chose:** Neon.
- **Options considered:** Supabase (Jose has used it before) and Railway. No specific reason for rejecting them was given beyond Neon's tie to Vercel.
- **Why:** Neon is directly related to Vercel, and Jose is interested in using Vercel.
- **Revisit if:** Not set yet. All three are Postgres, so switching would mean changing the connection string.

### D1a. Core language, UI library and database: TypeScript, React, PostgreSQL
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Confirm the base stack from SPEC.md.
- **Chose:** TypeScript, React and PostgreSQL.
- **Options considered:** None weighed.
- **Why:** Jose sees these as the standard choices, so they weren't a close call.
- **Revisit if:** Not set yet.

### D1. Include auth in scope
- **Date / week:** 2026-10-03, Weekend 0
- **Question:** Build the optional auth and mock-history feature, or cut it as SPEC.md suggests cutting first?
- **Chose:** Include auth.
- **Options considered:** Cut auth (anonymous mocks plus share links only), which SPEC.md lists as the first cut.
- **Why:** Jose wants to do the whole project, including the optional parts.
- **Revisit if:** Not set yet. A cut trigger (for example, "Week 2 not done by Oct 18") still needs to be chosen.

---

## Open (not decided yet)

- Which specific Anthropic model (check current pricing and structured-output support).
- How the daily spending cap and per-IP limit are enforced.
- Client-side data fetching and state (belongs to Week 1, task 12).
- Check Auth.js's current status in its docs.
