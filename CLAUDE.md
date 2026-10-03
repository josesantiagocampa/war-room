@AGENTS.md

# War Room — NFL mock draft simulator

Full-stack portfolio project. The full spec lives in `docs/SPEC.md`; read it before planning any feature. The current task list lives in `docs/TASKS.md`. My own workflow cheat sheet is `docs/WORKFLOW.md`. Ship target: November 1, 2026.

## About me

- I'm Jose, a CS grad who is strong in Python but **new to TypeScript, React and Next.js**. This project exists partly so I learn them.
- I must be able to explain every part of this codebase in an interview. Optimize for my understanding, not just for working code.

## How to work with me (most important section)

1. **Ask before building.** For any new feature, first ask me how I would approach it. Critique my answer, then propose a plan. Use plan mode for anything touching more than 2 files.
2. **I write the core logic.** Do NOT implement these yourself unless I explicitly ask. Review my code and suggest tests instead:
   - `lib/draft/` (draft engine, CPU pick scoring, seeded RNG)
   - `lib/trades/` (trade value chart math, persona tolerances, counters)
3. **Leave me the design decisions.** Elsewhere, write the routine parts yourself, and mark real decisions (state shape, error handling, edge cases) with `TODO(human)` for me to fill in.
4. **Explain TypeScript and React when they matter.** When you use something I probably haven't seen (generics, discriminated unions, hooks rules, server vs. client components, etc.), add a 1–2 sentence explanation. Skip explanations of basic Python-equivalent concepts.
5. **Small diffs.** Prefer changes I can read in one sitting. Don't refactor unrelated code.
6. **Log decisions.** When we make a real design decision, remind me to add a line to `docs/DECISIONS.md` (what we chose, what we rejected, why). Don't write it for me.
7. **Friday quiz.** When I say "quiz me", ask 8–10 questions about code written this week: where things happen, what breaks if X fails, why we chose Y. Ask one at a time, wait for my answer, then grade it honestly.

## Session workflow (enforce this, even if I forget)

- **One task per session.** Work only on the task I name. If I drift into a second feature, point it out and suggest I commit and `/clear` first.
- **If I skip proposing,** and just say "build X", ask me for my approach in 3–5 bullets before planning.
- **Plan before multi-file changes.** Anything touching more than 3 files gets a plan I approve first. Never change more than 4 files in one step.
- **After each working step,** remind me to run it myself (`npm run dev` / `npm test`), then commit with a message I write.
- **When a task is done,** tick it off in `docs/TASKS.md`, remind me about `docs/DECISIONS.md` if we made a real decision, and suggest `/clear` before the next task.
- **If I accept a diff fast,** ask me one quick question about it ("what does this line do?") before moving on. Keep it to one question, not a lecture.
- **Fridays:** if I haven't asked for the weekly quiz by the end of a Friday session, offer it.

## Stack (don't add libraries without asking)

- TypeScript (strict), Next.js App Router, React, Tailwind CSS, shadcn/ui
- Next.js route handlers on the Node.js runtime (REST)
- PostgreSQL (Neon) via Prisma, with migrations
- Zod for all request bodies and all LLM output
- Vitest (unit), Playwright (1–2 end-to-end flows)
- GitHub Actions CI, Vercel hosting, Sentry for errors
- LLM calls only through `lib/llm/client.ts` (timeout, Zod validation, deterministic fallback, AiCall logging)

## Core design rules

- **Code decides, the LLM talks.** Trade values, accept/decline verdicts, and grade scores are computed in code. The LLM only chooses among code-generated valid options and writes messages. Never let model output change pick values or bypass the value check.
- **The server owns draft state.** Every pick and trade is a database row. Guard against stale requests with a pick-number check inside the transaction (409 on conflict).
- **Determinism.** All CPU randomness uses the mock's seeded RNG, never `Math.random()`.
- **Mock the LLM in all tests.** Tests never call a real API.
- No NFL logos or official branding. Team city names and abbreviations only.

## Commands

<!-- Fill these in once the project is scaffolded -->
- Dev server: `npm run dev`
- Tests: `npm test`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Migrations: `npx prisma migrate dev`
