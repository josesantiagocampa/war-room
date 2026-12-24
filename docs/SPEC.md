# War Room: NFL Mock Draft Simulator

## Overview

War Room is a web app where you run a 3-round NFL mock draft against AI general managers who have personalities, propose trades, and grade every team's haul at the end.

**Pitch:** An NFL mock draft simulator where AI GMs negotiate trades within a deterministic value model and grade every draft.

**Status:** The draft against seeded CPU teams is working, including trades you propose, CPU trade-up offers, the CPU GM's messages (which remember your last three offers to that team, D61) and grades for every team. Results can be shared by link, with a preview title and a Copy link button. Your teams get a written explanation of their grade (D60), the whole draft gets a short written recap (D62), and each finished round gets a short note (D63). Sign-in is planned.

**Non-goals:** real-time multiplayer, all 7 rounds, player stat pages, a mobile app, a perfect prospect database, official NFL logos or branding.

## Stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript (strict mode) |
| UI | React, Next.js (App Router), Tailwind CSS, shadcn/ui |
| Server | Next.js route handlers on the Node.js runtime (REST) |
| Validation | Zod, for request bodies and LLM output |
| Database | PostgreSQL on Neon, with Prisma and migrations |
| Auth (planned) | Auth.js |
| AI | Anthropic API, Claude Haiku 5.5 with structured JSON output |
| Tests | Vitest, plus a Playwright test of a full draft against a separate database branch (D51); a second flow is planned |
| CI/CD | GitHub Actions and Vercel |
| Errors | Sentry for server and browser errors, with no user data (D53); structured server logs are planned |

## Core user flows

1. **Set up.** Pick your team or teams, the number of rounds (1 to 3) and how random the CPU is. No sign-in required.
2. **Draft.** A board shows the pick order and available prospects. CPU teams pick until it is your turn. When a round finishes, a short note about it appears under the picks (D63).
3. **Trade offers.** An AI GM may offer a trade, with the value math and a message in that GM's voice.
4. **Propose trades.** Offer picks to a team. Code decides the verdict and the GM explains it.
5. **Results.** Every team gets a grade, your teams get a short written explanation (D60), and a recap paragraph covers the whole draft (D62).
6. **Share.** Results live at a public URL, `/mock/<id>`. Its link preview shows your team and grade, and a Copy link button appears when the draft is finished (D57). A mock still in progress can be changed by anyone with the link until sign-in exists.
7. **History** (signed in). See and rerun past mocks.

## Architecture

One Next.js app does everything: React UI, server-rendered pages and REST route handlers. Postgres stores all state. The LLM is reached only through one guarded client.

```
browser -> Next.js route handlers -> Postgres
                |
                +-> pure draft and trade logic (no I/O)
                +-> lib/llm/client.ts -> LLM
```

## Data model

The server owns draft state, and every pick is a row. That makes mocks resumable, reproducible and shareable.

| Model | Key fields | Notes |
| --- | --- | --- |
| Prospect | id, name, position, school, boardRank, heightIn, weightLb, active | Seeded from `data/prospects.csv`. Never deleted. |
| Team | id (abbreviation), persona, needs | Seeded from `data/teams.csv`. |
| DraftSlot | overall, round, teamId, asOf | Template order, seeded from `data/draft-order.csv` (257 picks, rounds 1-7). |
| Mock | id, createdAt, rounds, temp, userTeams, seed, orderAsOf, gradeNotes, recap | The seed makes a mock reproducible. `gradeNotes` holds the written grade explanations (team id to sentence) and `recap` the paragraph about the whole draft. Both are empty until the first view of a finished mock (D60, D62). |
| MockPick | mockId, overall, round, teamId, prospectId | Copied from DraftSlot when the mock is created (the rounds it drafts). `teamId` changes on a trade. |
| FutureSlot | overall, round, originalTeamId, teamId, asOf | Template of the 2028 and 2029 picks (224 a year), seeded from `data/future-picks.csv`. `overall` is a made-up number: 1001 to 1224 for 2028, 2001 to 2224 for 2029. |
| OffBoardPick | mockId, overall, round, teamId, originalTeamId | Picks that are not on the board: the later 2027 rounds the mock does not draft, and every 2028 and 2029 pick (copied from FutureSlot). They can be traded but never picked. |
| RoundNote | mockId, round, text | The model's note about one finished round, one row per round, keyed by `(mockId, round)` so the first write wins (D63). |
| Trade | mockId, atOverall, teams, picks sent, values, accepted | Every legal offer you make, and each CPU offer you accept. |
| AiCall | mockId, purpose, model, outcome, durationMs, tokens | One per model call. Counted for the caps. No prompt or reply text. |
| Grade (planned) | | Stored grades. |

**Rows per pick instead of a JSON blob:** questions like "how often is a QB taken first?" are one SQL query, and a trade updates single rows.

## Draft engine

CPU picks are plain TypeScript with no LLM, so they are fast, free and testable.

- Score is `1 / boardRank`, times a multiplier for a team need (or a discount for an unneeded quarterback), plus seeded noise scaled by the mock's temperature.
- A persona sets the size of the need multiplier.
- A cap limits how far a top prospect can fall.
- Each pick builds its own generator from the mock's seed and the pick number.

The server runs CPU picks up to the user's next turn and saves them with the user's pick in one transaction.

## Trades and AI GMs

Code decides what is allowed and which offers are made; the LLM speaks in character.

- **Value model.** Every pick has points from the 2022 Rich Hill Draft Value Chart. A CPU team accepts if it receives at least 100% of the value it gives up (95% for trade-happy GMs).
- **Future picks.** The 2028 and 2029 picks can be traded too. A future pick is worth the median chart value of its round, times 0.9 (2028) or 0.81 (2029).
- **Rules.** 1 to 5 unused picks per side, from any of the seven rounds of 2027, 2028 or 2029, and whoever receives the single most valuable pick must send at least 2.
- **CPU offers.** When waiting would cost a team a player at a position it needs, with nothing comparable left at its next pick, code builds an offer of 2 to 5 picks to move up. It uses the team's picks in the rounds you draft first, then adds later 2027 rounds, and adds 2028 and 2029 picks only when those are not enough. A package always contains at least one pick from the rounds you draft. At most 3 teams call per pick, and the LLM only writes their messages.
- **Counters.** When the CPU declines a legal offer, code finds the cheapest extra pick of yours that makes it work, without the CPU gaining more than 150% of what it gives, and the GM says which pick it wants. Accepting it sends the new offer through the same check as any offer. There is one counter per offer, and none if your side already has 5 picks or no pick fits.
- **Replies.** The CPU GM answers each offer you make in a sentence or two, written after the code's verdict.
- **GM memory (D61).** The reply is also given your last 3 earlier offers to that team in this mock, each as accepted or declined with the share of value it brought, worked out in code. The GM may mention them once. Memory changes the words only, never the verdict.
- **Round commentary (D63).** When every pick of a round is made, the board asks for a note about that round: two or three sentences from facts code computed (that round's steals and reaches, the positions that ran, the trades made during it, and your picks). It is written once, saved, and shown under the picks, including on a reload and the share link. The last round has no note, because the recap covers it. The request is separate from the pick, so a pick never waits on the model.
- **Failure handling.** Every LLM call has a 5 second timeout and Zod validation, with a fixed fallback (a template message, or no text at all for grade explanations). The draft never breaks because the model did.
- **Cost and abuse limits.** At most 20 AI calls per mock and 200 per 24 hours. The last 4 calls of a mock are kept for what is written about the draft itself (up to 2 round notes, the grade explanations and the recap), so replies and CPU offers stop at 16 (D62, D63). The user sends no free text to the model, so there is no prompt-injection surface.

## Grades

Code computes each team's score from value captured (60%), needs filled (30%) and trade surplus (10%), and curves the letters across teams. Traded 2028 and 2029 picks count in the trade surplus at their chart value. A Futures column shows the 2028 and 2029 picks each team gained or lost, but it is not part of the score (D58). Grades are currently calculated on view.

**Explanations (D60).** The first time a finished mock is viewed, one LLM call writes one or two sentences for each of your graded teams, from the numbers above plus each pick's player, position and board rank. The text is saved on the mock, so later views and the share link make no AI call, and the model cannot change a grade. If the call fails, no explanation is shown and the next view tries again.

**Recap (D62).** At the same first view, a second model call writes one paragraph of three or four sentences about the whole draft. It is saved on the mock and shown above the table. Code picks the facts: the 3 biggest steals and reaches (players taken 10 or more spots away from their board rank), the 3 accepted trades that moved the most chart points, the best and lowest graded teams, and your teams' grades. The model only puts them in words and cannot change a grade. If the call fails, nothing is shown and the next view tries again.

**Planned:** storing the grades themselves, so viewing a result computes nothing.

## API

| Method | Route | Does |
| --- | --- | --- |
| POST | /api/mocks | Create a mock |
| GET | /api/mocks/:id | Read a mock and its picks |
| POST | /api/mocks/:id/pick | Make the user's pick and run the CPU picks |
| POST | /api/mocks/:id/trades | Propose a trade |
| POST | /api/mocks/:id/offers | List CPU trade-up offers for the pick on the clock |
| POST | /api/mocks/:id/offers/accept | Accept one CPU offer |
| POST | /api/mocks/:id/rounds | Write the notes of rounds that have just finished, and return all saved notes |
| POST | /api/mocks/:id/complete | Store grades and explanations (planned) |

A stale request, such as a double click, gets 409 Conflict. The guard is a conditional write inside the database.

## Testing

| Layer | What to test |
| --- | --- |
| Draft engine | Same seed, same draft; no duplicate picks; needs drop after a pick |
| Trade math | Chart totals, persona tolerances, rejected offers |
| LLM boundary | Invalid JSON, timeouts and bad choices fall back cleanly (mocked client) |
| API routes | Wrong-turn pick returns 409, bad body returns 400 |
| Full flow | Create a mock, draft, see the grades (done, D51); open the share link in a fresh browser (done, D57) |

Tests never call a real model.

## Deployment

Vercel hosts the app, Neon hosts Postgres, and GitHub Actions runs lint, typecheck, tests and build. Secrets live in environment variables, never in the repo.

## Possible later work

Free-text negotiation (with prompt-injection handling), aggregate stats across mocks, future-year picks in trades.
