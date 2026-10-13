# War Room: AI NFL Mock Draft Simulator — Build Spec

Oct 1, 2026 · updated Oct 11, 2026 to match decisions D1–D25 · @Jose

## Overview

War Room is a web app where you run a 3-round NFL mock draft against AI general managers who have personalities, propose trades, and grade every team's haul at the end. Ship it live in 4 weeks, then go back to applications full-time.

**Pitch (one line, for the resume and recruiters):** An NFL mock draft simulator where AI GMs negotiate trades within a deterministic value model and grade every draft.

**Goals**

- Add the modern full-stack signal the resume lacks: TypeScript, React, Next.js, Node.js, Prisma, testing, CI/CD.
- Be a product a recruiter understands in 5 seconds and wants to click.
- Use AI as a real feature with clear boundaries, giving a strong interview story about where an LLM belongs and where it doesn't.
- Have real users: target 25+ completed mocks from people who aren't you before you put user numbers on the resume.
- Be something you can explain line by line at the architecture level.

**Non-goals**

- Real-time multiplayer drafts, all 7 rounds, player stat pages, a mobile app.
- Perfect prospect data. A credible top 150 is enough.
- Official NFL logos or branding. Use team city names and abbreviations only.

**Time budget.** 4 weeks at about 15 hours a week (60 hours total). If you can only give 8–10 hours, cut auth and the trade-request feature from the MVP and keep the rest. Decided Oct 3 (D1): auth stays in scope. It is still first on the cut list below if the schedule slips.

**Skills removed from the resume.** Dropping the POS project removes Java from your projects. Java stays in the skills line, which is fine because you don't plan to target Java-heavy roles.

## Stack and why

Every choice below is either common in junior full-stack postings and missing from your resume, or the boring standard pick that keeps you from wasting hours. Postgres and REST you already have. The new keywords are TypeScript, React, Next.js, Node.js, Tailwind, Prisma, Zod, Vitest, Playwright and GitHub Actions.

| Layer | Choice | Why this one |
| --- | --- | --- |
| Language | TypeScript (strict mode) | The single most requested skill you lack. Strict mode forces you to understand your types. |
| UI | React + Next.js (App Router) | The default React framework in postings. One repo holds frontend and backend. |
| Styling | Tailwind CSS + shadcn/ui | Very common in postings. Looks polished without design work. |
| Server | Next.js route handlers on the Node.js runtime (REST) | Lets you honestly list Node.js. No separate Express server to deploy. |
| Validation | Zod | Validates request bodies and the LLM's JSON with one schema. |
| Database | PostgreSQL on Neon | Managed, free tier, branching for preview deploys. |
| ORM and migrations | Prisma | More common in postings than Drizzle. Schema file plus migrations covers the spec's schema-management goal. |
| Auth | Auth.js with GitHub or Google sign-in | Only needed for saved draft history. Never hand-roll auth. |
| AI | Anthropic API (a small, cheap model) with structured JSON output | Output is checked by Zod before the app trusts it. |
| Unit tests | Vitest | Tests the draft engine and trade math, where bugs actually hide. |
| End-to-end test | Playwright (1–2 flows) | Recognizable keyword; one happy-path test is enough. |
| CI/CD | GitHub Actions + Vercel | Lint, typecheck, test and build on every push; Vercel deploys main and previews PRs. |
| Errors and logs | Sentry free tier + structured server logs | Covers the spec's logging and error-handling goal cheaply. |

**Skills line after the project:** add TypeScript, React, Next.js, Node.js, Tailwind CSS, Prisma, Vitest, Playwright and GitHub Actions. Only list what you used for real.

## Core user flows

One main flow carries the whole product: set up a mock, draft against AI GMs, get grades, share the result.

1. **Set up.** Pick your team (or several), the number of rounds (1–3), pick timer speed, and CPU randomness ("chalk" vs "chaos"). No sign-in required.
2. **Draft.** A live board shows the pick order, who is on the clock, the available prospects (filterable by position) and your team's needs. CPU teams pick automatically on a short timer.
3. **Trade offers come in.** When it's near your pick, an AI GM may offer a trade. You see the picks involved, the value math, and a one-line message in that GM's voice. Accept or decline.
4. **You propose trades.** Pick a team and offer picks. The value check decides fair or unfair; the AI GM accepts, declines, or counters, explaining why in character.
5. **Pick.** On your clock, select a prospect. The board updates and the draft moves on.
6. **Results.** After the last pick, every team gets a letter grade and a 2–3 sentence explanation. Your team gets a longer breakdown.
7. **Share.** Results live at a public URL like `/mock/<id>` (a uuid) with a preview image, ready for Reddit, X or a group chat.
8. **History (signed in only).** See your past mocks and rerun one with the same settings.

## Architecture overview

One Next.js app does everything: React UI, server-rendered share pages, and REST route handlers. Postgres stores all state, and the LLM is reached only through one guarded client.

&#91;embedded content: War Room architecture · one Next.js app, three external services\]

The browser only talks to the route handlers. The draft engine and trade math are pure functions with no I/O, which is why they're easy to test. Every model call goes through the LLM client, so the app keeps working when the model doesn't.

## Data model

The server owns draft state, and every pick and trade is a row. That makes mocks resumable after a refresh, replayable, and shareable, and it gives Postgres a real job. Static data (prospects, teams, pick order) is seeded from hand-written CSV files in `data/`; everything else is written during a mock.

| Model | Key fields | Notes |
| --- | --- | --- |
| Prospect | id (name slug), name, position, school, boardRank, heightIn?, weightLb? | Seeded from `data/prospects.csv`: 150 prospects ranked by Jose's own judgment (D21, D22). Positions are QB, RB, WR, TE, OT, IOL, DL, EDGE, LB, CB, S. Height and weight are display-only and may be empty. No tier. |
| Team | id (official abbreviation, e.g. KC), persona, needs | Seeded from `data/teams.csv`. `persona` is an enum with three values: best-available, needs-driven, trade-happy. Needs are the team's top 3 positions in priority order; code converts that order to weights on a log scale (D24, D25). No city or nickname column: the UI shows abbreviations only. |
| DraftSlot | overall, round, teamId, asOf | Seeded from `data/draft-order.csv`: 101 picks (rounds of 32, 32 and 37; the seed script computes `round`). `teamId` is the team that holds the pick today; there is no original-owner column. Hand-edited weekly and stamped with an as-of date (D23, D24). Whether a Mock copies this order when it is created or reads it live is a Task 4 decision. |
| Mock | id (uuid), createdAt, rounds, temp, seed, currentPick, orderAsOf | `seed` makes every mock reproducible, which also makes tests deterministic. `temp` is the chalk-to-chaos dial, an Int from 1 (chalk) to 100 (chaos), range-checked with Zod at creation. `currentPick` is a stored number that the stale-request guard compares (D26). `orderAsOf` records which version of the pick order the mock was copied from. Not in the schema yet: the user's teams (open question), `userId` (waits for auth) and `status`/`completedAt` (a mock is finished when none of its picks is empty). |
| MockPick | mockId, overall, round, teamId, prospectId? | One row per pick per mock, copied by value from DraftSlot when the mock is created; the key is mockId + overall. `teamId` is the current owner and changes when a pick is traded. `prospectId` is empty until the pick is made. `madeBy` (user or cpu) is not in the schema yet. Prospects and teams are referenced by foreign key; deletes are Restrict, since prospects and mocks are never deleted. |
| Trade | mockId, fromTeamId, toTeamId, picksSent, picksReceived, valueSent, valueReceived, status, gmMessage | Status: proposed, accepted, declined, countered. |
| Grade | mockId, teamId, letter, score, explanation | Written once when the mock completes. |
| AiCall | mockId, kind, model, latencyMs, inputTokens, outputTokens, ok | Your observability table and cost guard. |
| User, Account, Session | Auth.js standard tables | Only if you build auth. |

**Two decisions to be able to defend:**

- **Rows per pick instead of one JSON blob.** Queries like "how often is a QB taken at 1?" become one SQL query, and trades update a single row. The cost is more writes, which is trivial at this scale.
- **A seeded random generator.** The same seed plus the same user actions gives the same draft. That's what lets you write real tests for randomized CPU behavior.

## Draft engine: CPU picks

CPU picks are plain TypeScript with no LLM. They are fast, free, testable and explainable. The engine is a pure module (`lib/draft/engine.ts`) that takes state plus a seed and returns the next state, so it runs identically in tests and on the server.

For each available prospect p, a CPU team t computes a score:

```latex
\text{score}(t,p) = w_{bpa}\,V(p) \cdot M(\text{pos}_p) + w_{need}\,N(t,\text{pos}_p) + \varepsilon
```

- **V(p)** is board value from consensus rank. Use a decaying curve so pick 5 vs 15 matters more than pick 85 vs 95.
- **M(pos)** is a positional premium: QB, OT and EDGE above 1; RB and off-ball LB below 1.
- **N(t, pos)** is the team's need weight for that position, reduced after they draft one.
- **w\_bpa and w\_need** come from the GM persona. A best-available GM leans on V; a needs-driven GM leans on N.
- **ε** is seeded noise. The randomness setting (`temp`, 1 to 100) scales it: "chalk" is near zero, "chaos" is large.

The team then picks from its top 5 by sampling with a softmax over scores, using the seeded RNG. This produces realistic reaches without picks that look absurd.

**How the server advances the draft.** The client calls `POST /api/mocks/:id/advance`. The server simulates CPU picks until it's the user's turn or the draft ends, saves them in one transaction, and returns them. The client animates them on its timer. That's one request per user pick instead of one per CPU pick, and it keeps the server authoritative.

## Trade system and AI GMs

Code decides what is allowed; the LLM decides what a GM would want among allowed options, and says it in character. That split is the core of the project and the best interview story in it.

**1. The value model (deterministic).** A trade value chart assigns points to every pick (use a published Rich Hill-style chart, entered once as a constant for picks 1–101; the chart is extended past 96 by hand). A trade is judged by comparing total points sent vs. received. Each persona has a tolerance: a trade-happy GM accepts at 95% of fair value, while best-available and needs-driven GMs use a default tolerance (set in Week 2 with the trade math). The earlier "conservative" and "aggressive" personas were dropped (D25).

**2. When CPU teams offer trades.** Before each user pick, code checks whether any CPU team's top target is likely to be gone before its own pick (its target ranks above where the board will probably be by then). If so, code generates up to 3 valid trade-up offers that pass the value check.

**Pick capital modifier.** A team's willingness to trade up scales with how much draft capital it holds: total trade-chart points across its remaining picks, relative to the league average. A team with extra picks offers trade-ups more often and tolerates slightly worse value; a team with few picks rarely does. Optionally, also try a second value chart (such as the Harvard-style chart Jose mentioned) and compare how the drafts feel. Verify the chart's source before using it.

**3. What the LLM does.** It receives the team's persona, needs, target prospect and the candidate offers. It returns structured JSON: which offer to make (or none), and a short message in the GM's voice. It never invents picks or values.

```ts
const GmOfferDecision = z.object({
  choice: z.number().int().min(0).max(2).nullable(), // index into code-generated offers
  message: z.string().max(280),
  targetProspectId: z.string(),
});
```

**4. When the user proposes a trade.** Code computes the value and the verdict (accept, decline, or counter). For a counter, code finds the smallest extra pick from your side that makes it fair. The LLM only writes the GM's reply explaining the verdict in character.

**5. Failure handling.** Every LLM call has a 6-second timeout and is validated with Zod. On timeout, bad JSON or an API error, the app falls back to a deterministic choice and a template message, and logs it in AiCall. The draft never breaks because the model did.

**6. Cost and abuse limits.** Use a small, cheap model. Cap AI calls at about 12 per mock and limit mocks per IP per day. In the MVP the user never sends free text to the model, so there is no prompt-injection surface. If you later add free-text negotiation, that becomes a point to address explicitly.

## AI draft grades

The score is computed in code; the LLM writes the explanation. That keeps grades consistent between runs and stops the model from handing out random A's.

- **Numeric score per team (code):** value captured (board value of players taken vs. the value of the slots used), needs filled (weighted need coverage), and trade surplus (net trade-chart points). Combine them into 0–100 and map to a letter grade.
- **Explanation (LLM):** one batched call per completed mock sends all teams' picks, scores and score components, and asks for a 2–3 sentence explanation per team plus a longer breakdown for the user's team. Validate the output with Zod and fall back to a template sentence built from the components.
- **Store the grades** in the Grade table so the share page loads instantly with no AI call on view.

One batched call per mock instead of 32 calls keeps cost and latency low. That's another small decision worth mentioning in an interview.

## API surface

Seven REST endpoints cover the product. Every request body is validated with Zod, every response is typed, and errors return a consistent JSON shape with a status code.

| Method | Route | Does |
| --- | --- | --- |
| POST | /api/mocks | Create a mock from settings; returns its id and initial state. |
| GET | /api/mocks/:id | Full state: picks so far, available prospects, pending offers. |
| POST | /api/mocks/:id/advance | Simulate CPU picks until the user's turn; may return a CPU trade offer. |
| POST | /api/mocks/:id/pick | User selects a prospect; rejects if it's not their turn or the player is taken. |
| POST | /api/mocks/:id/trades | User proposes a trade; returns the verdict, any counter, and the GM message. |
| POST | /api/mocks/:id/trades/:tradeId/respond | User accepts or declines a CPU offer. |
| POST | /api/mocks/:id/complete | Compute grades, store them, mark the mock complete. |

The share page `/mock/:id` and the history page are server-rendered React pages that read the database directly. They don't need API routes.

**Concurrency edge case worth handling:** two quick clicks on Pick, or a pick sent while a trade is processing. Guard with a check on the current pick number inside the transaction, so a stale request fails with 409 Conflict instead of corrupting the draft.

## Testing strategy

Test the logic hard and the UI lightly. The draft engine and trade math are where real bugs live, and they're pure functions, so they're cheap to test.

| Layer | Tool | What to test | Rough count |
| --- | --- | --- | --- |
| Draft engine | Vitest | Same seed gives the same draft; no player picked twice; needs drop after a pick; chalk mode follows the board closely | 10–15 |
| Trade math | Vitest | Chart totals; persona tolerances; counter finds the smallest fair add; impossible trades rejected | 8–12 |
| LLM boundary | Vitest with a mocked client | Valid JSON is used; invalid JSON, timeouts and out-of-range choices fall back cleanly | 4–6 |
| API routes | Vitest against a test database | Wrong-turn pick returns 409; bad body returns 400; advance stops at the user's pick | 5–8 |
| Full flow | Playwright | Start a 1-round mock, make a pick, finish, open the share page | 1–2 |

CI runs all of this on every push. The LLM is always mocked in tests: tests that hit a real API are slow, flaky and cost money.

## Deployment and operations

Vercel hosts the app, Neon hosts Postgres, and GitHub Actions gates every merge. Expected cost is $0–10 a month, almost all of it LLM usage.

- **Environments:** local (Docker Postgres or a Neon dev branch), preview (Vercel preview per PR, with a Neon branch), production.
- **Secrets:** `DATABASE_URL`, `LLM_API_KEY`, `AUTH_SECRET` and OAuth keys in Vercel environment variables. Never in the repo. Commit a `.env.example` with names only.
- **Migrations:** `prisma migrate deploy` runs in the deploy step. Seed scripts load prospects, teams and draft order from CSV.
- **CI pipeline:** install, lint, typecheck, unit tests, build. Playwright runs against the preview deploy.
- **Logging and errors:** Sentry captures exceptions with the mock id attached. Server logs are structured JSON with route, mock id and latency. The AiCall table tracks every model call's latency, tokens and success.
- **Cost guard:** a hard daily cap on AI calls (an env var). Past the cap, the app uses deterministic fallbacks instead of failing.
- **Data refresh:** the draft order is edited by hand once a week until the season ends, then the seed is re-run (D23). The prospect board is a snapshot that can be refreshed the same way.

## 4-week build plan

Ship by Sunday, November 1, assuming you start the weekend of October 3–4 at about 15 hours a week. Each week ends with a done check; if a week slips, cut from Scope cuts rather than extending the deadline. Keep sending targeted applications and outreach throughout; just lower the volume during the build.

**Weekend 0 (Oct 3–4): learn just enough**

- [ ] Official React tutorial (tic-tac-toe) in TypeScript
- [ ] Official Next.js Learn course, App Router chapters through data fetching
- [ ] Create the repo, Next.js app, Tailwind, shadcn/ui, Prisma, Neon, Vercel deploy of a hello-world page
- [ ] GitHub Actions running lint, typecheck and build

Done when: a blank app is live on Vercel and CI is green.

**Week 1 (Oct 5–11): data and engine, no AI**

- [ ] Curate the prospect CSV (150 prospects) and team needs; cap this at one day
- [ ] Draft order as a hand-edited CSV (101 picks) with an as-of date; updated weekly, no update script in Week 1
- [ ] Prisma schema, migrations, seed scripts
- [ ] Pure draft engine with seeded RNG, plus its Vitest tests
- [ ] Create, get, advance and pick endpoints
- [ ] An ugly draft board: pick order, available players, your pick button

Done when: you can run a full 3-round mock end to end in the browser, ugly but correct.

**Week 2 (Oct 12–18): trades and AI**

- [ ] Trade value chart and trade math, plus tests
- [ ] User-proposed trades with counters
- [ ] CPU trade-up detection and candidate offers
- [ ] LLM client with Zod validation, timeout, fallback and AiCall logging
- [ ] GM personas and messages; draft grades with one batched call
- [ ] Results page

Done when: a full mock includes at least one AI trade offer and ends with grades, and killing the API key still lets the mock finish.

**Week 3 (Oct 19–25): product polish**

- [ ] Real UI: draft board layout, pick animations, timer, position filters, trade modal, mobile layout
- [ ] Share page with preview image
- [ ] Optional: Auth.js and mock history
- [ ] Sentry, rate limits, daily AI cap
- [ ] Playwright happy-path test in CI

Done when: a friend can run a mock on their phone without you explaining anything.

**Week 4 (Oct 26–Nov 1): ship and get users**

- [ ] Fix whatever the first 5 testers break
- [ ] README: screenshots or GIF, architecture diagram, the LLM-vs-code design decision, how to run locally
- [ ] Post it: your fantasy league, Saints fan communities, r/NFL\_Draft (read each community's self-promotion rules first)
- [ ] Write the resume bullets with real numbers and swap out the POS project
- [ ] Walk through your own code and practice the interview questions below

Done when: it's live, on your resume, and strangers have used it. Then stop building.

## Scope cuts and stretch goals

Cut from the top of the first list when behind schedule. Touch the second list only after November 1, and only if users ask for it.

**Cut first, in this order:**

1. Auth and mock history (anonymous mocks plus share links are enough)
2. Preview images on share pages
3. User-proposed counters (keep accept or decline only)
4. Rounds 2–3 (ship a 1-round mock)
5. CPU-initiated trade offers (keep user-proposed trades, so the AI still has a job)

**Never cut:** deployment, the draft engine tests, the LLM fallback path, the README.

**Stretch (after shipping, only if justified):**

- Free-text negotiation with a GM, with explicit prompt-injection handling
- Aggregate stats page ("most common pick 1 across all mocks"), built with SQL
- Future-year picks in trades
- Saints-specific mode for your fan communities

## How I learn on this project

AI writes the plumbing; I write and decide the parts I'll be asked about. The rule: I make every design decision, and I hand-write the core logic.

| Part | Who writes it | Why |
| --- | --- | --- |
| Config, boilerplate, Tailwind/shadcn UI scaffolding | Claude, then I read every file | Low learning value, high time cost |
| Prisma schema and API routes | Me first, Claude reviews | Core full-stack skills interviewers probe |
| Draft engine and trade math | Me, by hand; Claude only reviews and suggests tests | The heart of the project and my best interview story |
| React components with real state (draft board, trade modal) | Claude in Learning style leaves `TODO(human)` pieces for me | Where React actually clicks |

**The loop for every feature:**

1. **I propose first.** Before Claude writes anything, I write 3–5 bullets on how I'd build it. Claude critiques it before implementing.
2. **Claude works in Learning style** (`/output-style learning`), explaining its choices and leaving design decisions marked `TODO(human)` for me.
3. **I log decisions.** One line per real decision in `docs/DECISIONS.md`: what I chose, what I rejected, why. This becomes interview prep for free.
4. **Friday quiz.** At the end of each week, Claude quizzes me on that week's code: "where does X happen," "what breaks if Y," "why not Z." Anything I miss, I reread and redo.
5. **Rewrite drill.** Once a week, I delete one function I didn't write and rewrite it from memory.

## Interview defense and resume bullets

Before this goes on your resume, you should be able to answer each of these out loud in under 2 minutes without opening the code.

- [ ] Walk me through what happens, end to end, when I click Pick.
- [ ] Why does the server own draft state instead of the browser?
- [ ] Why not let the LLM decide trades? (Cost, latency, determinism, and users talking it into lopsided deals.)
- [ ] What happens when the model times out or returns garbage?
- [ ] How do you test code that uses randomness? (Seeded RNG.)
- [ ] How do you prevent a double-click from making two picks? (Pick-number check in a transaction, 409.)
- [ ] Why Postgres and rows per pick instead of a JSON blob or MongoDB?
- [ ] How would this change with 10,000 concurrent drafts? (Stateless servers already scale; next would be connection pooling, caching static prospect data, and queueing grade generation.)
- [ ] What does a server component do vs. a client component in your app?
- [ ] What would you build next, and what would you never build?

**Resume bullet templates** (fill in real numbers only after launch):

- Built and deployed War Room, a full-stack NFL mock draft simulator (TypeScript, Next.js, React, PostgreSQL, Prisma) used by \[N\] people to run \[M\]+ mock drafts
- Designed AI GMs that negotiate trades via LLM structured output constrained by a deterministic trade-value model, with Zod validation and fallbacks keeping drafts working through \[X\]% of model failures
- Wrote \[N\] Vitest and Playwright tests for a seeded, reproducible draft engine; set up CI/CD with GitHub Actions and Vercel preview deployments

## Risks

| Risk | Why it bites | Mitigation |
| --- | --- | --- |
| Data curation eats the week | Hand-ranking 150 prospects and 32 teams' needs is tedious | Hard one-day cap. A rough top 150 is fine; credibility matters more than precision. |
| Learning React and TypeScript slows week 1 | Everything is new at once | Weekend 0 tutorials; keep the week 1 UI ugly on purpose. |
| AI-generated code you can't explain | Fast now, fatal in interviews | Read every generated file before committing; rewrite anything you can't explain; do the interview checklist in week 4. |
| Feature creep | The idea is fun, and fun projects grow | Scope cuts list; hard stop on November 1. |
| Building replaces job hunting | A project feels productive; outreach feels bad | Keep a daily minimum of applications and direct messages, even on heavy build days. |
| No real users | Without them the bullets are weaker | Share it in week 4 with your league and fan communities; ask 5 people directly. |
| Trademark concerns | NFL marks and logos are protected | Team city names and abbreviations only; no logos; a note that the site isn't affiliated with the NFL. |
| LLM cost spike | A popular post could mean many calls | Daily cap with deterministic fallback; small model; batched grades. |
