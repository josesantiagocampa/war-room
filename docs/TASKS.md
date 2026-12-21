# War Room: Tasks

Rule: one task per session. Commit (message you write), then `/clear`, before the next task.
Each task says who writes it. "Jose" means you hand-write it and Claude reviews. "Claude + TODO(human)" means Claude does the routine parts and leaves design decisions marked for you.
Order is a proposal. Reorder it if your own reasoning says otherwise, and log why in `docs/DECISIONS.md`.

## Before Week 1 (Weekend 0, not done yet)

- [x] React tutorial (tic-tac-toe) in TypeScript
- [x] Next.js Learn course, App Router chapters through data fetching
- [x] Neon database created, Prisma installed and connected
- [x] Vercel hello-world deploy
- [x] GitHub Actions running lint and build

## Week 1: data and engine, no AI (Oct 5-11)

Done when: you can run a full 3-round mock end to end in the browser, ugly but correct.

- [x] **1. Tooling baseline.** Add `typecheck` and `test` scripts, install Vitest and Zod, confirm TypeScript strict mode, get one trivial test passing. *(Claude + TODO(human))* Done when: `npm run typecheck`, `npm run lint` and `npm test` all run green.
- [x] **2. Prospect data.** Curate the top 200-250 prospects in a CSV (finished at 150, see D21 and D22). Hard cap: one day. *(Jose)* Done when: the CSV exists, with fields you chose and can justify.
- [x] **3. Team and draft-order data.** Teams, needs, personas, and the 3-round pick order as data files. Decide whether the "update from standings" script is Week 1 or later. *(Jose)* Done when: 32 teams and 101 slots exist as data. (`teams.csv` and `draft-order.csv` both exist, order as of 2026-10-13. No update script in Week 1, see D23.)
- [x] **4. Prisma schema (Week 1 models only).** Write 3-5 bullets on what must be stored and why, then draft the schema yourself and Claude reviews. Trades, grades, AiCall and auth wait for Week 2. *(Jose)* Done when: you can explain every field and relation out loud.
- [x] **5. Migration and seed script.** First migration, then a script that loads your CSVs. *(Claude + TODO(human))* Done when: Prisma Studio shows your teams, prospects and slots.
- [x] **6. First vertical slice.** One server-rendered page that reads prospects from the database and lists them. First time Next.js, Prisma and Tailwind meet. *(Claude + TODO(human))* Done when: the page shows real rows, and you can explain server vs. client component here.
- [x] **7. Seeded RNG.** A small deterministic random generator and its tests. *(Jose, in `lib/draft/`)* Done when: same seed gives the same sequence, tested. (`createRng(seed, pick)` in `lib/draft/rng.ts`, 6 tests in `tests/rng.test.ts`; Jose drafted it, Claude wrote the final version at his request, see D35.)
- [x] **8. CPU pick scoring.** The function that scores or chooses a prospect for a CPU team, plus tests. *(Jose, in `lib/draft/`)* Done when: tests cover no duplicate picks, needs dropping after a pick, and chalk vs. chaos. (`choosePick` in `lib/draft/pick.ts`, 10 tests in `tests/pick.test.ts`; Jose designed it and wrote the overdue half, Claude wrote the scoring half, the formula pieces and the tests at his request, see D36.)
- [x] **9. Draft advance logic.** The pure function that runs CPU picks until the user's turn or the end, plus tests. State shape is your decision. *(Jose, in `lib/draft/`)* Done when: same seed and same user actions give the same draft, tested. (`advance` in `lib/draft/advance.ts`, 6 tests in `tests/advance.test.ts`, see D37. Known gap: teams still use their original needs, not needs minus positions already drafted.)
- [x] **10. Create and read endpoints.** `POST /api/mocks` and `GET /api/mocks/:id`, with Zod-validated bodies and one consistent error shape. Read the Next.js docs in `node_modules/next/dist/docs/` first (see AGENTS.md). *(Claude + TODO(human))* Done when: you can create and fetch a mock with a REST client. (`lib/mocks.ts`, `lib/api/errors.ts`, `app/api/mocks/route.ts` and `app/api/mocks/[id]/route.ts`, 5 schema tests in `tests/mocks.test.ts`, see D38. Jose chose the design; Claude wrote the code at his request. Known gap: the pooled Neon URL was rejected, so local `.env.local` uses the direct URL; fix before deploying.)
- [x] **11. Advance and pick endpoints.** `POST /api/mocks/:id/advance` and `POST /api/mocks/:id/pick`, saved in a transaction, with a stale-request guard that returns 409. Error handling is your decision. *(Claude + TODO(human))* Done when: a wrong-turn or double pick returns 409, tested. (`checkPick` in `lib/mock-pick.ts` with 10 tests; `makePick` and `advanceMock` in `lib/mocks.ts`; routes under `app/api/mocks/[id]/pick` and `advance`; see D40. Called by hand with curl.exe: wrong turn, repeat pick and repeat advance all return 409. Known gap: the lost-race branch (`count` 0) has no automated test, it needs a test database.)
- [x] **12. Ugly draft board.** A client component with pick order, available players and a pick button, wired to the endpoints. *(Claude + TODO(human))* Done when: you finish a full 3-round mock in the browser. (`app/new/` setup form, `app/mock/[id]/page.tsx` server page and `draft-board.tsx` client board; `/pick` now also runs the CPU picks, see D41 and D42. Jose played a full 3-round draft as NO locally: 101 rows, 0 empty. Claude wrote `mergePicks` at his request. Known gaps: no unit test for `mergePicks`; live site not checked yet, and the pooled Neon URL gap from task 10 may still break it.)

## Follow-ups

- [ ] **Inactive prospects in saved mocks (D43).** `getProspects()` returns only active players, so the mock page and `advance` cannot look up a prospect who was picked and later set to `active = false`. Split "who can still be picked" (active only) from "look up a name or position" (all prospects). Touches `lib/prospects.ts`, `app/mock/[id]/page.tsx` and `lib/mocks.ts`, so plan first. *(Jose designs; Claude + TODO(human))* Done when: a saved mock with an inactive player picked shows his name and position, and his team's needs drop correctly. Until then, do not set `active = false` for anyone who may already be in a saved mock.

## Week 2: trades and AI

- [x] **13. Trade value chart and verdict.** Pick values for 1-101 and a pure function that accepts or declines an offer, with tests. (`evaluateTrade` in `lib/trades/trades.ts`, tests in `tests/trades.test.ts`, see D45.)
- [ ] **14. User-proposed trades.** `POST /api/mocks/:id/trades`: judge the offer, move the picks in one transaction, then run CPU picks if the user traded away the pick on the clock (D42), and a way to make the offer on the board. Counters come later.

## Later weeks (not planned in detail yet)

Rest of Week 2: counters, CPU trade-up offers, LLM client, GM messages, grades, results page. Week 3: UI polish, share page, Sentry, Playwright. Week 4: ship and get users. See `docs/SPEC.md`.
