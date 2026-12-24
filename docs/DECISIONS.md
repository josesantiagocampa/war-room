# Decisions

One entry per design decision, newest first. Numbers are stable because code comments refer to them, so there are gaps.

## Template

### D#. Short title
*YYYY-MM-DD*
- **Decision:** What we went with.
- **Alternatives:** What else was considered, and why it lost.
- **Why:** The reasoning.
- **Revisit if:** What would make us change this.

---

### D63. Round commentary is written once per finished round, by a separate request, and saved in its own table
*2026-12-23*
- **Decision:** When every pick of a round below the last drafted round has a player, the board asks `POST /api/mocks/:id/rounds` once, and the server writes a note of two or three sentences for each such round that has none. A 3-round mock gets notes for rounds 1 and 2, a 1-round mock gets none; the recap (D62) covers the last round. Code works out the facts (`roundFacts` in `lib/grades/round-notes.ts`): that round's steals and reaches (the same code as the recap, run on the round's picks), the positions taken at least 3 times (the 2 biggest runs), the accepted trades made while a pick of that round was on the clock (counted, with the 3 biggest by chart points), and the picks of your teams. Each note is a row in `RoundNote`, keyed by `(mockId, round)` and saved with `createMany({ skipDuplicates: true })`, so the first write wins. Saved notes are loaded with the page, so a reload and the share link show them without an AI call. The notes use `endOfDraft` calls and `CALLS_RESERVED_FOR_END` goes from 2 to 4 (up to 2 round notes, grade notes and the recap), so replies and CPU offers stop at 16 of the 20 calls per mock.
- **Alternatives:** Writing the note inside the pick request, after its transaction (the pick would wait up to 5 seconds for the model). Writing all notes with the recap at the end (nothing to read during the draft). A JSON column on `Mock` like `gradeNotes` (two rounds written at the same time can overwrite each other, and the first-write-wins rule needs a unique key). Leaving notes under the 16-call limit with replies and CPU offers (a mock with many trades would get none). A note for the last round too (it repeats the recap).
- **Why:** A model call is slow and optional, so it is its own request: the pick returns at once and the note appears when it is ready. The server decides which rounds are complete from the saved picks, so an early or repeated request writes nothing and costs nothing. The model only words facts that code computed, so a note cannot change a pick, a trade or a grade. The worst case is two notes per mock, about the cost of the recap.
- **Known limits:** Two requests made at the same moment can each cost a call; the first save is kept and the second viewer sees their own text once. A note the model could not write is left out and asked for again on the next load; a mock that has used all its calls has none. A pick that crosses a second round writes both notes together. The text is checked for length, not for whether it matches the facts. The Prisma reads and the save have no automated test (they need a test database), and the board component has no test.
- **Revisit if:** A note for the last round is wanted, notes should appear while the draft continues without a page load, or the cap changes.

### D62. The draft recap is written once per mock, from facts computed in code, and the last two AI calls are kept for the results page
*2026-12-23*
- **Decision:** The first time a finished mock is viewed, one model call writes a paragraph of three or four sentences about the whole draft, and it is saved in `Mock.recap` and shown above the grades table (including on the share link). Code works out the facts (`recapFacts` in `lib/grades/recap.ts`): the 3 biggest steals and 3 biggest reaches (a player taken at least 10 spots away from his board rank), the 3 accepted trades that moved the most chart points (by team and chart total, never by pick number), the best and lowest graded team, and the grades of your teams. The recap is a separate call from the grade explanations (D60), and the page starts both at once. A call with `endOfDraft: true` may use the last 2 of a mock's 20 calls; every other call stops at 18. (D63 raised the reserve to 4 for round commentary, so other calls now stop at 16.)
- **Alternatives:** Writing the recap in the same call as the grade explanations (one call fewer, but a bad reply would lose both and the working D60 code would change). A recap per user team (D60 already does that). Giving the model the raw picks and trades (more tokens, and it could pick its own "steals"). Storing the recap inside `gradeNotes` (a JSON column shared with another feature and its retry rule). A template paragraph as the fallback (more wording to keep in step with the facts). Raising the cap instead of reserving (more spend, and a heavy trader could still use every call before the end).
- **Why:** Replies and CPU offer messages share the 20-call cap with the end-of-draft calls, so a mock with many trades could use them all and then get neither grade explanations nor a recap. Keeping 2 back means the results page has its calls however many offers were made, and the daily cap of 200 still bounds the bill. Code picks the facts and the model only phrases them, so a recap cannot change a grade. The text is saved, so later views and the share link make no AI call.
- **Known limits:** The first view of a finished mock can take up to the 5 second timeout longer (both calls run together, so not two). Two people opening a fresh mock at the same moment can each cost a call; the first save is kept and the second viewer sees their own text once. If the model cannot answer, nothing is shown or saved and the next view tries again; a mock that has used all its calls shows no recap. The reserve is per mock only. The paragraph is checked for length, not for whether it matches the facts. The Prisma read and save has no automated test (it needs a test database).
- **Revisit if:** Round commentary is added (it needs its own place in the cap), a check of the text against the facts is added, or the cap changes.

### D61. A CPU GM remembers your last three offers when it replies
*2026-12-23*
- **Decision:** When a CPU team answers an offer, the prompt includes the last 3 earlier `Trade` rows of the same mock with that team, oldest first, each as accepted or declined and the share of value it brought (CPU receives divided by CPU gives, rounded). Code builds this text (`gmMemory` in `lib/llm/gm-memory.ts`) and the rows are read in `proposeTrade` before the current offer is saved. Memory changes the words only: the verdict, the counter and the fallback lines are the same as without it. It covers replies to your offers, not the CPU's own offer messages.
- **Alternatives:** Memory across mocks (needs sign-in, D59). All offers in the mock from any team (a GM would speak of offers made to others). A stored summary on `Mock` (a second copy that can disagree with the rows). Giving the model the raw rows (more tokens, and it could do its own arithmetic). Letting memory move the acceptance threshold, for example after several lowballs (a rule change, and the model must not change values or verdicts).
- **Why:** The rows already exist for every legal offer, so there is no migration. The percentage is worked out in code, so the model repeats a number instead of computing one. No extra model call, so the 20-per-mock cap (D48) is not affected, only a few more input tokens per reply.
- **Known limits:** The history is read before the save, so two offers sent at the same moment do not see each other. CPU offers you accepted count as history too. The order matters: the query returns newest first and is reversed, and nothing but a test of the query would catch a missing reverse. The query is not covered by an automated test (it needs a test database). The model is asked to mention earlier offers only once, and the text is checked for length, not for whether it matches the history.
- **Revisit if:** Sign-in exists (memory across mocks), CPU offer messages should remember too, or a test database is added.

### D60. Grade explanations are written once per mock, for the user's teams, and saved
*2026-12-23*
- **Decision:** The first time a finished mock is viewed, one model call writes a sentence or two for each of the user's graded teams, and the text is saved in `Mock.gradeNotes`. Later views and the share link read the saved text. The model is given only numbers the code computed (grade, rank, value, needs, trade points, futures, and each pick with the player's name, position and board rank) and cannot change a grade. If the model gives nothing usable, nothing is saved and nothing is shown, and the next view tries again.
- **Alternatives:** Writing on every view (a call per reload, and the text changes each time). Writing inside the last pick (adds delay to a pick that already runs the CPU picks). Explaining all 32 teams (about 1,300 tokens of output for lines few people read). A fixed template sentence as the fallback (more wording to keep in step with the grade rules).
- **Why:** One call per mock, about $0.0003 on the current model, counted against the existing caps (D48). The text is the same for everyone who opens the link. Because the grade comes from code before the model is asked, a wrong or odd sentence cannot change a score. The reply limit grows with the number of teams (`maxTokens`), since a reply cut off by the limit is invalid JSON.
- **Known limits:** The first view of a finished mock can take up to the 5 second timeout longer. Two people opening a fresh mock at the same moment can each cost a call; the first save is kept. A mock that has used its 20 calls shows no explanations and checks again on every view. Saved text is not rewritten if the grade rules change later. The sentence is checked for length and team, not for whether it is true to the facts.
- **Revisit if:** Explanations for CPU teams are wanted, grades are stored (then store the notes with them), or a check of the text against the facts is added.

### D59. The first release ships without sign-in, analytics or a mock-creation limit
*2026-12-23*
- **Decision:** Release the app as it is. Sign-in (Auth.js), history, analytics and a limit on how many mocks can be created are not built. The home page lists what a visitor can do today instead of a Done/Planned list.
- **Alternatives:** Sign-in so a mock can only be changed by its owner. Vercel Analytics for page views. A per-visitor limit on `POST /api/mocks`, counted from the database.
- **Why:** Spend is already bounded by the AI caps (20 calls per mock, 200 per 24 hours, D48), and mocks created in bulk would only add rows to a free-tier database. No sign-in keeps the first step to one click. Mock counts in the database and Sentry show whether the app is used, without a new dependency.
- **Known limits:** Anyone with the link can still change a mock that is in progress (D57). There is no history of past mocks.
- **Revisit if:** The app gets real traffic, the database or the AI bill grows, or mocks need an owner.

### D58. The grades table shows futures gained or lost, but they are not scored
*2026-12-23*
- **Decision:** The grades table has a Futures column: the 2028 and 2029 picks a team holds now minus the ones it started with, and the same difference in chart points, for example `+2 (+14.3)`, or `-` when nothing moved. `gradeDraft` takes the off-board picks as an optional fifth argument and adds `futuresCount` and `futuresValue` to each `TeamGrade`. Both are left out of the score, so scores and letters are the same with or without them. `getGrades` selects `offBoardPicks` (pick number, holder, original team) for this. A team with no board picks is still not graded, so its futures are not shown.
- **Alternatives:** Adding held futures to the value measure (60%). Counting a held future in the trade measure again. Showing the number held or the total chart value held, which is close to the same for every team because each starts with 14.
- **Why:** Future pick numbers and values are made up (D55), and the value measure carries the most weight, so scoring them would put invented numbers into the biggest part of a grade. Futures already count in the trade points at the moment they change hands (D55), so a second count would score the same trade twice. Showing the net change tells teams apart, and it changes no existing grade, so finished mocks keep their scores. Mocks made before D55 have no future rows and show `-`.
- **Known limits:** The column is information only. A team that traded away every board pick is dropped from the table with its futures. The chart points use the same made-up discount as trades (0.9, 0.81).
- **Revisit if:** Future picks get real positions or values (then consider scoring them in the value measure and regrading), or teams with no board picks should appear in the table.

### D57. The share page is the existing results URL, with a link preview and a Copy link button
*2026-12-23*
- **Decision:** A finished mock is shared by its own address, `/mock/<id>`, which was already public and shows the grades. Three things were added. `generateMetadata` in `app/mock/[id]/page.tsx` sets the page title and the Open Graph title and description, which chat apps read to build a link preview. For a finished mock the title lists each of the user's teams with its grade, for example `NYJ B+ · mock draft`; for a mock still in progress, an unknown id, or a user team with no grade, it is the generic `Mock draft`. A `Copy link` button (`copy-link-button.tsx`, a client component) appears next to the heading once the draft is finished. The end-to-end test opens the finished mock in a second, empty browser context and checks the grades, the button and the title. `getMock` and `getGrades` are wrapped in React's `cache`, so the metadata function and the page share one query each per request.
- **Alternatives:** A separate read-only share route or a share token, which adds a second URL and a table for nothing the id does not already give. A generated preview image (`opengraph-image`), which costs rendering time and a font for a small gain over a text preview. Making an in-progress mock read-only for visitors, which needs an owner and so needs sign-in. A plain `getGrades` call in both the metadata function and the page, which runs the grading query twice per visit and could let the title and the page disagree if a pick landed between the two.
- **Why:** The page already answers the question "what does a stranger see", so the work is what surrounds it: a preview that says something about this mock, and an easy way to copy the address. The title uses the same grades the page shows, so the two cannot differ. Next.js removes duplicate `fetch` calls by itself but not database calls, so `cache` is what keeps the query to one.
- **Known limits:** Anyone with the link can still make picks and trades on a mock that is not finished. The random id is the only protection until sign-in exists. The title shows grades but the preview has no image. The Copy link click handler is not covered by a test (the clipboard needs a permission grant in the browser), only that the button is there.
- **Revisit if:** Sign-in is added (an owner could make unfinished mocks read-only for others), a preview image is wanted, or mocks need to be shared before they are finished.

### D56. A declined offer gets one counter: one extra pick from the user
*2026-12-23*
- **Decision:** When a legal offer is declined, the CPU team answers with a counter: the same offer with one more pick from the user's side. `counterOffer` (`lib/trades/counter.ts`) is pure code. It tries the user team's unused picks that are not already in the offer, cheapest chart value first (ties go to the lower pick number), and takes the first one for which `evaluateTrade` judges the new offer legal and accepted and for which the user's side is worth at most 150% of what the CPU gives (`MAX_OVERPAY`, D49). There is no counter when the offer was already accepted or broke a rule (400), when the user's side already has 5 picks, or when no pick fits. `POST /trades` returns `counter: { extraPick, userSends } | null` next to the verdict. A counter is not stored and has no `Trade` row. The GM's reply is the same single model call as before: it is told which pick the counter asks for and says so in character; if the model cannot be used, a fixed line names the pick ("We could do it if you add pick 70."). Accepting a counter makes the dialog tick the pick and send the new offer through the same `POST /trades`, so the server judges it again from the saved board. It is saved like any other offer, so a declined offer followed by an accepted counter is two `Trade` rows. Grades are unchanged.
- **Alternatives:** Working out the missing value and finding the smallest pick above it, which repeats the persona tolerance, the "most valuable pick needs 2 picks" rule and the 5-pick limit, and can suggest a pick that then breaks one of them. Asking for the smallest pick whatever its size, which can ask for far more than the gap. A stored counter with its own accept endpoint, which is a second copy of the truth that can go stale when the board changes. Countering only when an offer is close. Countering by changing the CPU's side or by several rounds of haggling. A separate model call for the counter.
- **Why:** Reusing `evaluateTrade` for every candidate means a counter can never be one the server would then refuse, and a change to a rule or a persona's tolerance applies to counters with no edit. Resending an ordinary offer keeps one path for judging and saving trades, and leaves the browser unable to force a result.
- **Known limits:** A counter only adds a pick from the user's side; it never swaps or removes a pick. The 150% limit means a large gap with only large picks available gets no counter. There is one counter per offer and no memory of earlier ones. Covered by unit tests of the rule, the reply and the schema; the dialog flow was not clicked through when this was written.
- **Revisit if:** Counters should also change the CPU's side, the 150% limit feels too tight, or a counter should survive a page reload.

### D55. 2028 and 2029 picks can be traded
*2026-12-23*
- **Decision:** Every pick of the next two drafts (7 rounds, 224 a year) can be traded. A pick is a whole number everywhere (`Trade` stores `Int[]`, the request schemas and `applyTrade` use numbers), so a future pick gets a made-up number: 2028 is 1001 to 1224 and 2029 is 2001 to 2224, computed by `futureNumber` in `lib/trades/future-picks.ts` as `(year - 2027) * 1000 + (round - 1) * 32 + the original team's position among the 32 team ids sorted alphabetically + 1`. The year and round are read back from the number (`futureInfo`), so a value never needs the team. **Data:** `data/future-picks.csv` (year, round, original team, owner, asOf) is a snapshot dated 2026-12-21. The seed refuses unknown teams and any year and round without exactly one pick per original team, then replaces the whole `FutureSlot` template table. `createMock` copies it into `OffBoardPick`, which gains a nullable `originalTeamId` (set only for future picks) so screens can say "2028 round 3, from DAL". **Value:** the median of that round's 2027 chart values, times 0.9 for 2028 and 0.81 for 2029 (a 2028 round 1 pick is worth about pick 19 or 20). A conditional pick is treated as a plain pick of its round. **Rule change:** whoever receives the single most valuable pick (by value, not pick number) must send at least 2 picks; equal best values mean nobody is moving up and one pick each is fine. **CPU offers:** three tiers, each tried only if the one before finds nothing: board picks; plus later 2027 rounds; plus futures. Tiers 2 and 3 must contain at least one board pick. The package search now builds only groups of 2 to 5 picks and stops a group as soon as it is over the cap. **Grades:** unchanged. Futures count only through the trade points (the chart value of what a team received minus what it sent), which already includes them.
- **Alternatives:** String pick ids (`2028-R3-DAL`): cleaner, but they change the `Trade` column type, need a migration of saved trades and touch about ten files. Storing futures in `DraftSlot`: every reader of the order would have to filter by year. A separate trade table for futures: two code paths for one trade. Keeping "lowest number is the best pick": a 2028 round 1 pick has a large number and would count as worse than a 2027 round 7. Valuing futures a team still holds in the value part of its grade: it is a new grading rule and needs its own decision.
- **Why:** Numbers keep the whole trade path unchanged, so only `pickValue`, the schema check and the moving-up rule had to learn about futures. Reading the year and round from the number keeps the value function pure and usable in the browser. Replacing the template table on every seed is safe because nothing points at a `FutureSlot`: each mock copies its own picks.
- **Known limits:** A future pick a team still holds is not part of its grade's value part, and a team with no picks left is not graded (the grades page says so). The numbers depend on the alphabetical order of the 32 team ids, so adding or removing a team would renumber every future pick and break saved trades. The source's "total picks" column disagreed with its own round lists for three teams; the round lists were followed, and one team keeps its own 2028 round 7 because no trade of it was listed. The 2029 data lists only the picks that moved. The seed checks which original teams appear, not who owns each pick. Mocks created before this change have no future picks. The offers search takes about 100 ms with every CPU team holding about 22 picks.
- **Revisit if:** Grades should reward waiting (count futures a team holds), a third year is added (one more discount step and number range), conditional picks need their real terms, or the team list changes.

### D54. All seven rounds of 2027 picks can be traded
*2026-12-22*
- **Decision:** A mock still drafts 1 to 3 rounds, but every 2027 pick (1 to 257) can be traded. `data/draft-order.csv` holds all 257 picks, and the seed derives the round from the last pick of each round (32, 64, 100, 137, 180, 221, 257), refuses a file that is not exactly picks 1 to 257, and refuses an unknown team. When a mock is created, rounds up to its length become `MockPick` rows (the board) and the rest become rows of a new per-mock table, `OffBoardPick` (mockId, overall, round, teamId, no prospect), in the same transaction. A trade is judged and saved over both lists: the board decides whose turn it is and the trade pool decides what can move, and a traded pick is updated in whichever table holds it. The value chart runs to pick 257 (the source stops at 256, so 257 repeats 0.9). A side may send at most 5 picks. Grades and how far a CPU team will reach for a player still read only the first 101 chart values (`RANKED_PICKS`), so a longer chart does not change them. CPU offers try board-only packages first. Only if none fits do they add off-board picks, and a package must always contain at least one board pick. A team calls only if it has an unused later board pick and two unused later picks in all.
- **Alternatives:** Storing rounds 4-7 as `MockPick` rows, which makes the board and the end-of-draft check wait on picks nobody makes. Reading the shared `DraftSlot` for trades, which cannot record a trade in one mock without changing every mock. One package rule with no tiers, where "cheapest" would often pick a pile of late picks over a clean offer. Allowing packages made only of late picks, which no team would offer for an early pick. Keeping the chart at 101 and the cap at 3 picks a side, which makes late picks too small to matter.
- **Why:** Each mock owns its picks, so a trade changes rows only in that mock. A separate table leaves the existing board logic (first pick without a player is on the clock) untouched. Tiers keep every offer that existed before unchanged.
- **Known limits:** The Picks list does not show off-board picks, only the trade dialog does. Mocks created before this change have no off-board rows, so they can only trade board picks. Compensatory picks can move the round ends, and the seed check will refuse a file that no longer matches them. The package search tried every group of a team's later picks, which is fine for about 12 picks a team and slow for many more (replaced in D55).
- **Revisit if:** A mock can draft more than 3 rounds (off-board picks would have to become board picks), 2028 and 2029 picks become tradable (done in D55, with made-up pick numbers), or offers feel too small or too crowded with late picks.

### D53. Sentry: errors only, reported explicitly, no user data
*2026-12-22*
- **Decision:** `@sentry/nextjs` is set up by hand with three pieces: `instrumentation.ts` (server `init` plus `onRequestError`), `instrumentation-client.ts` (browser `init`) and `withSentryConfig` in `next.config.ts` (imported from `@sentry/nextjs/config`). Errors only: no tracing and no session replay. The DSN is set only on Vercel (`SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN`), so local development, Vitest and the Playwright run send nothing. `dataCollection` switches every category off (user info, cookies, headers, request and response bodies, query parameters, database query data, local variables in stack frames). Errors the API routes catch themselves (the 503 branches, including `/api/health`) are reported by `reportError` in `lib/api/report-error.ts`, which captures and then waits up to 2 seconds for the event to be sent. 400, 404 and 409 replies are not reported. `app/error.tsx` and the new `app/global-error.tsx` report in `useEffect`, only when the error has no `digest`. The build uploads source maps with `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` (Vercel only); the SDK deletes the client copies after the upload.
- **Alternatives:** Sentry's setup wizard, which writes more files than needed and defaults to broader collection. Relying on `onRequestError` alone, which never sees errors a route catches and answers itself. A bare `captureException` in each `catch`, which can lose the event when a serverless function is frozen after its response. Reporting every `error.tsx` error, which doubles each server render error (the server already reported the real one; the browser gets a generic copy with a `digest`). Setting the DSN everywhere and filtering by environment in Sentry.
- **Why:** The release's default data collection is broad (cookies, headers, bodies and local variables are on unless disabled), and the app has no need for any of it. The DSN is public by design (it can only send events), so only the auth token and the temporary test key were treated as secrets. A temporary test route, now removed, showed on the live site that an escaped error, a caught error and a browser error all arrive, and that stack traces show the original TypeScript file and line.
- **Known limits:** Browser reports are lost for visitors with an ad blocker. A failing request is slower by up to 2 seconds while the event is sent. `/api/health` reports each database failure, so a monitor polling it during an outage would send many events. Render errors in `error.tsx` and `global-error.tsx` were not triggered on the live site.
- **Revisit if:** Event volume nears the free quota (set a rate limit on the DSN key), tracing or replay becomes useful, or a monitor starts polling `/api/health`.

### D52. Security upgrades stay inside the current major versions
*2026-12-21*
- **Decision:** Next.js and `eslint-config-next` move from 16.3.8 to 16.5.3 (the first release that fixes all advisories on the 16.3 line), still exactly pinned. Zod moves to 4.6.7 and its range floor to `^4.6.7`. `npm audit fix` (without `--force`) updates the rest within existing ranges, and the Prisma client, adapter and CLI are kept on the same version (7.10.1). `npm audit fix --force` is not used.
- **Alternatives:** Jumping to the latest of everything, which adds unrelated change to a security fix. Upgrading only Next.js and Zod and leaving the dev-tool findings, which keeps `npm audit` noisy. Forcing the remaining Prisma fix, which downgrades Prisma to 6.12.0.
- **Why:** The advisories were read against the code. The app uses no `use cache`, Server Actions, Edge runtime or image optimization, so most Next.js findings did not apply, but the fix is a same-major bump and cheap. Zod's memory finding applies to the array fields in request bodies. Vite, cross-spawn, minimatch, semver and typescript-eslint are build-time tools. 117 unit tests, typecheck, lint, the build and the end-to-end test pass after the change.
- **Known limits:** `npm audit` still reports 3 high findings: `effect` (a ReDoS in `Schema.TemplateLiteral`), reached only through the Prisma CLI's config package. It is not in the running app, and the only offered fix is a Prisma downgrade.
- **Revisit if:** Prisma publishes a release that bumps `effect`, or CI starts failing on audit results.

### D51. End-to-end test of a full draft
*2026-12-21*
- **Decision:** One Playwright test (`e2e/draft.spec.ts`) creates a mock, takes the best available player on each of the user's turns, and checks that the draft completes with a grade row for each of the 32 teams, before and after a page reload. It runs in Chromium against a production build on port 3100, which is never an already-running server. It uses a separate Neon branch named `e2e`, set by `E2E_DATABASE_URL` (a direct, unpooled URL, kept in `.env.e2e.local` locally and a repository secret in CI). The config throws if the variable is missing, and the server starts with an empty `ANTHROPIC_API_KEY`, so the template messages are used. CI runs it after the build, after `prisma migrate deploy` on the branch.
- **Alternatives:** Using the development database, which fills it with test mocks and risks real data. Stubbing the API in the browser, which skips the server and database. Covering trades and offers too, which the unit tests already cover. Running it only on a developer's machine.
- **Why:** The unit tests cover pure functions, so nothing else checked that the pages, routes and database work together. A branch is isolated and free. The reload shows the draft was saved by the server. With no API key, runs are free and repeatable.
- **Known limits:** The branch copies the data as it was when created, so a new draft order or team list needs a fresh branch (the test expects 32 graded teams). CI builds the app twice, once for the build step and once for the test. The test does not cover trades, offers or the model's replies.
- **Revisit if:** Trades or sign-in change the main flow, CI becomes slow, or the share page is built (the spec's full flow ends there).

### D50. Draft order updates replace the old one
*2026-12-21*
- **Decision:** `data/draft-order.csv` holds the current 2027 order for rounds 1-3 (100 picks) with the date it was taken. A new order replaces the whole file, and the seed deletes draft slots that are no longer in it.
- **Alternatives:** Keeping the old 101st slot, which would give a team a fourth-round pick in a three-round draft. Deleting it by hand after each change.
- **Why:** The order will keep changing until the draft. Each mock copies its picks when it is created, so old mocks are unaffected.
- **Revisit if:** Rounds 4-7 are added for trades.

### D49. CPU trade-up offers
*2026-12-21*
- **Decision:** While the user is on the clock, up to 3 CPU teams offer to move up, one offer each. A player is within reach of a pick if the chart value of the player's board rank is at least 80% of the pick's value. A team calls when, at a position it still needs, the best available player is within reach of the current pick, is ranked before the team's next pick, and no other player there ranked at or after that next pick is within reach of it. It offers its cheapest 2 or 3 later picks worth 100% to 150% of the user's pick. Code chooses the offers with no randomness. One model call words all the messages, which name no player. `POST /api/mocks/:id/offers` lists them and `POST /api/mocks/:id/offers/accept` accepts one; the server works the offers out again, and only accepted offers are saved.
- **Alternatives:** Letting the model pick one offer or none. A fixed number of spots for "within reach". Calling whenever the target will be gone, ignoring other players at the position. No upper limit, or 120%, on the package. Saving every offer and message.
- **Why:** A move up is worth paying for when waiting leaves nothing comparable, which is a drop between tiers. The chart scales "within reach" with the draft: 2 spots at pick 5, 11 at pick 40. Without an upper limit, late picks drew packages far above their value. Choosing in code keeps the same board giving the same offers.
- **Known limits:** In simulations on the current data, about 70 to 80% of picks in the first 64 draw three offers. A team that moves up still picks through the normal CPU logic, so it may take someone else. Accepted offers raise the user's trade grade, because the team moving up pays at least full value. Messages are not saved, so each page load on the clock can spend an AI call.
- **Revisit if:** Calls feel too frequent, late offers are easy profit, or AI call caps are reached in normal use.

### D48. LLM client and the GM's trade reply
*2026-12-21*
- **Decision:** All model calls go through `lib/llm/client.ts`, using the official SDK and `claude-haiku-5-5` with thinking off. A call gets 5 seconds and no retries; any failure returns the caller's fixed fallback, and the client never throws. Each call writes an `AiCall` row (purpose, model, outcome, duration, token counts) before it starts, and no prompt or reply text. Calls stop at 20 per mock and 200 per 24 hours. The first caller is the CPU GM's reply to a trade offer, written after the trade is saved, in the same request, and shown under the code's verdict.
- **Alternatives:** Plain `fetch`. A larger model. Retrying. Fetching the reply in a second request, which shows the verdict at once but adds a route and a loading state. Logging after the call, which lets simultaneous requests all pass the cap. Storing the text.
- **Why:** The reply is flavor, so it must never delay a trade for long or make it fail. Code has already decided, and the prompt holds only server data, so there is no user text to inject. Calling after the transaction keeps the row lock short.
- **Known limits:** The verdict can take up to 5 seconds longer. Requests landing within milliseconds of each other can slightly exceed a cap; prepaid credits with auto-reload off are the hard limit. One heavy user can use up the day's calls.
- **Revisit if:** The wait is noticeable, the replies are too flat, or the caps are reached in normal use.

### D47. Draft grades
*2026-12-21*
- **Decision:** Every team with a pick is graded from three measures: value (chart value of the board ranks taken over the value of the picks used), needs filled (weighted by priority) and net trade points. Each becomes a percentile among the graded teams, combined 60/30/10 into a 0 to 100 score. Letters are curved by rank, A+ to D. Grades are shown on `/mock/[id]` and calculated on each view.
- **Alternatives:** 50/30/20 or 45/45/10 weights, a fixed letter scale, a separate results page, storing grades when the draft ends.
- **Why:** Value leads, and trades only nudge because only the user trades today. A curve keeps a spread of grades. Percentiles stop one measure from swamping the others. Calculating on view avoids a migration until AI explanations need stored grades.
- **Known limit:** A change to team needs would change the grades of old drafts.
- **Revisit if:** AI explanations are added (store the grades), or CPU teams start trading.

### D46. User-proposed trades
*2026-12-21*
- **Decision:** `POST /api/mocks/:id/trades` takes the pick on the clock, both teams and the picks each sends. It runs only while the user is on the clock. Every legal offer is saved in a `Trade` table, accepted or declined. An accepted trade changes `teamId` on the picks, and if the user traded away the current pick, the CPU picks run in the same transaction. The board offers this in a shadcn `Dialog` that shows each pick value and both totals.
- **Alternatives:** An inline panel on the board. Showing only the verdict. Saving accepted trades only.
- **Why:** Visible values explain why an offer passes or fails, and declined offers help tune tolerances later. The transaction locks the current pick and matches the owner on every write, so a pick and a trade sent at once cannot leave a CPU team on the clock.
- **Known gap:** The simultaneous-request paths have no automated test.
- **Revisit if:** Counter offers or CPU offers need offer statuses beyond accepted or declined.

### D45. Trade verdict: chart value and persona tolerance
*2026-12-21*
- **Decision:** A CPU team accepts an offer if the chart value it receives is at least its tolerance times the value it gives up: 95% for trade-happy GMs, 100% for best-available and needs-driven. Each side sends 1 to 3 unused picks from the current mock. Whoever receives the best pick in a trade must send at least 2 picks. The chart is the 2022 Rich Hill Draft Value Chart, picks 1 to 101. Team needs do not affect the verdict. No future-year picks or counter offers yet.
- **Alternatives:** 98% or 105% tolerance for the two stricter personas. At 98%, a user could move up one spot for free, because neighboring picks are within 2% of each other from about pick 33 on. Allowing one-for-one swaps let a trade-happy GM give up pick 33 for pick 35 alone. Jimmy Johnson's chart.
- **Why:** Moving up should always cost something, with trade-happy GMs as the easier partners. The 3-pick limit stops a pile of late picks from buying a top pick.
- **Revisit if:** Users can farm value from the 95% deals, or offers feel too easy or too hard.

### D43. Board refresh from outside rankings; hide prospects, never delete
*2026-11-04* (board refreshed again 2026-12-21)
- **Decision:** `data/prospects.csv` ranks players by the average of a 173-player ranking and a 100-pick mock draft. A player missing from one list counts as just past its end, and one high mock pick absent from the ranking is placed by hand. Players in neither list are marked `active = false`. Every page or rule that names a saved pick loads all prospects, and only the choice of who can still be picked uses `active`.
- **Alternatives:** Averaging the previous board in as a third list, which keeps stale ranks alive. Removing hidden players from the CSV (the seed never deletes) or deleting the rows (blocked by the foreign key from saved picks).
- **Why:** The two newest sources replace older opinions, and saved mocks keep their players.
- **Known limits:** A refresh changes the grades of old mocks, which are calculated on view. The mock draft has no height or weight, so those are entered by hand for a mock-only player.
- **Revisit if:** New rankings arrive.

### D42. Pick and CPU picks in one request, all or nothing
*2026-11-04*
- **Decision:** One endpoint saves the user's pick and runs the CPU picks up to the next user turn in a single transaction. If any part fails, nothing is saved and the user retries. The separate `/advance` route was removed.
- **Alternatives:** Two requests. A closed tab between them leaves a saved pick with a CPU team on the clock and nothing to move the draft.
- **Why:** The database should never be left mid-turn. A retry is cheap and safe because the RNG is seeded, so it produces the same CPU picks.
- **Cost:** One request can take up to about 25 writes (15 s transaction timeout).
- **Revisit if:** The request is too slow, or trades need CPU picks to run without a user pick.

### D41. Draft board: one page for live and finished mocks
*2026-11-03*
- **Decision:** A setup form creates the mock and goes to `/mock/[id]`, which serves both a live and a finished draft. A server component loads the data and passes it to a client board that holds the picks in state. Responses are merged into that state; after an error the board reloads from the server. A mock is finished when no pick is empty.
- **Alternatives:** An endpoint for the prospect list (an extra request for data that does not change during a draft). Reloading the whole mock after every pick. A stored `completedAt`, left out of the MVP.
- **Why:** The share link and the draft are the same thing under one id, and passing props avoids a request.
- **Revisit if:** Completion time is needed, or auth should limit who can pick.

### D40. Stale requests get 409, guarded inside the write
*2026-11-02* (the two-endpoint flow was replaced by D42)
- **Decision:** A stale or out-of-turn pick gets 409 `CONFLICT`. The guard is a conditional `updateMany` on `{ mockId, overall, prospectId: null }`; a count of 0 means another request got there first. An unknown or inactive prospect is 404 with `field: "prospectId"`.
- **Alternatives:** Checking first and writing afterwards (two requests can both pass the check). A stored current-pick number (see D38).
- **Why:** The request is well formed but conflicts with the current state. The early `checkPick` function is pure, so the rules are tested without a database.
- **Known gap:** The simultaneous-request branch has no automated test, since it needs a real database.
- **Revisit if:** Auth arrives and "not your team" should become 403.

### D38. Create and read endpoints
*2026-11-01*
- **Decision:** `POST /api/mocks` takes `rounds`, `temp` (0 to 1) and `userTeams`, validated with Zod. The server picks the seed and writes the mock plus one `MockPick` row per slot in one transaction. `GET /api/mocks/:id` returns the mock and its picks, with prospect ids only. The current pick is the first one with no prospect. Every error has the shape `{ error: { code, message, field? } }`.
- **Alternatives:** Writing the picks after the transaction (a crash would leave a half-built mock). A stored `currentPick` (a second copy of the truth). Joining prospect details into every pick.
- **Why:** A mock exists completely or not at all, and error codes let the browser react without parsing text.
- **Revisit if:** The `userTeams` string array lets bad data in, or writing 101 rows per create is too slow.

### D37. Draft advance: a pure CPU loop over the list of picks
*2026-10-29*
- **Decision:** `advance` runs CPU picks until the user's turn or the end of the draft and returns the whole draft. The available pool and each team's current needs are derived from the picks, not stored.
- **Alternatives:** Keeping the pool as state (two copies can disagree). Passing in a generator that lives across requests (serverless instances do not share memory).
- **Why:** One source of truth, and the same seed plus the same user actions gives the same draft.
- **Revisit if:** Recomputing on every pick gets slow.

### D36. CPU pick scoring
*2026-10-27*
- **Decision:** Score is `1 / boardRank`, times a multiplier (above 1 for a team need, below 1 for an unneeded quarterback), plus seeded noise scaled by the mock's temperature. A prospect ranked r must be taken by overall pick `ceil(2.5r + 1)`, except quarterbacks.
- **Alternatives:** Applying persona as a filter after ranking (talent should usually beat need). A hard block on unneeded quarterbacks (too many would fall). One noise value shared by all prospects (it never changes the order).
- **Why:** Score gaps shrink down the board, so drafts are predictable early and looser later. The cap prevents absurd slides.
- **Revisit if:** The top of the board feels too strict or too loose.

### D35. A new random generator for each pick
*2026-10-27*
- **Decision:** Store only the mock's seed. Each pick builds a generator from (seed, pick number): a hash mixes the two, then mulberry32 produces the numbers.
- **Alternatives:** One generator from the seed per request (repeats numbers). Storing a draw counter or a queue of numbers. Keeping state in memory.
- **Why:** Retries and user picks cannot shift the numbers used by later picks.
- **Revisit if:** Neighboring picks look correlated.

### D34. Pages that read the database render on every request
*2026-10-27*
- **Decision:** `force-dynamic` on those pages, with one app-wide error boundary that shows a reference digest and never the raw error.
- **Alternatives:** Rendering once at build time, which would serve old data after a re-seed.
- **Why:** The data changes without a deploy.
- **Revisit if:** Pages get slow and need caching.

### D33. CSVs are the source of truth; the seed never deletes
*2026-10-27*
- **Decision:** The seed validates each row with Zod, checks the whole dataset (duplicate ids, repeated needs, duplicate slots), then upserts everything in one transaction.
- **Alternatives:** Editing rows in the database, or wiping and reloading.
- **Why:** Upserts would silently hide duplicate ids, so they are checked before writing.
- **Revisit if:** The seed outgrows its transaction timeout.

### D32. MVP scope: the draft first
*2026-10-12*
- **Decision:** Ship a complete 3-round draft against seeded CPU teams first. Trades, AI messages, grades, auth and share pages come after.
- **Alternatives:** Including trades or grades in the first release.
- **Why:** A deployed, working draft is useful on its own and the rest can be added to it.

### D31. Mock fields
*2026-10-12* (`temp` amended by D38)
- **Decision:** A uuid id, `rounds` 1 to 3, a `temp` dial from chalk to chaos, and a random seed stored per mock.
- **Alternatives:** A short slug (needs collision handling). Chalk or chaos as an enum.
- **Why:** The stored seed makes a mock reproducible while different mocks still differ.

### D30. Schema shape
*2026-10-12*
- **Decision:** `Position` and `Persona` are enums, team needs are an ordered list, and `boardRank` is not unique.
- **Alternatives:** Plain text positions, a separate needs table, a unique rank.
- **Why:** A unique rank would reject swapping two players during a re-ranking.

### D29. Weekly data updates and resumable mocks
*2026-10-12*
- **Decision:** A mock in progress may see updated ranks. Its pick order cannot change (D27). Mocks can be resumed after a refresh.
- **Alternatives:** A maintenance window; no resume.
- **Why:** Mocks last minutes, and loading by id is needed for share links anyway.

### D28. Prospects are never deleted
*2026-10-12*
- **Decision:** Picks reference prospects and teams by foreign key with restricted deletes. An `active` flag controls who new mocks can draft.
- **Alternatives:** Copying player data into each mock. Negative ranks to hide players.
- **Why:** Old mocks must keep working, and a flag does not overload the rank.

### D27. Each mock copies the pick order
*2026-10-12*
- **Decision:** `DraftSlot` is a template. Creating a mock copies its slots into `MockPick` rows.
- **Alternatives:** Pointing at the shared slots, or one table for both.
- **Why:** Re-seeding the order cannot change an existing mock.

### D26. Stored current pick number
*2026-10-12* (replaced by D38: the current pick is now derived)

### D25. Ordered needs, one persona per team
*2026-10-10*
- **Decision:** Each team lists 3 needs in priority order and one of three personas: best-available, needs-driven, trade-happy.
- **Alternatives:** Stored weights; five personas (the two dropped ones behaved too much like the others).
- **Revisit if:** Teams feel too similar.

### D24. Team and draft-order data
*2026-10-10*
- **Decision:** `data/teams.csv` and `data/draft-order.csv` (101 picks), teams identified by abbreviation, edited by hand with an as-of date. No original-owner column.
- **Why:** Few edits per season, and no team names or logos.

### D23. Data freshness
*2026-10-10*
- **Decision:** The draft order is updated during the season; the prospect board is a snapshot.
- **Why:** The order can change a lot in a week.

### D22. Prospect ranking by own judgment
*2026-10-07* (refreshed by D43)
- **Decision:** Rank prospects by hand and call the column `boardRank`.
- **Alternatives:** Scraping a site's board, rejected over terms of service.

### D21. Prospect CSV fields
*2026-10-07*
- **Decision:** `id` (name slug), name, position, school, `boardRank`, height, weight, `active`. Positions: QB, RB, WR, TE, OT, IOL, DL, EDGE, LB, CB, S.
- **Alternatives:** Tiers and ages (dropped), numeric ids.
- **Why:** A tier duplicates the rank. Kickers and punters are irrelevant in 3 rounds.

### D20. Tooling baseline
*2026-10-07*
- **Decision:** Vitest with tests in `tests/`; `typecheck` runs `next typegen && tsc --noEmit`; CI runs lint, typecheck, test, build.
- **Why:** Fast checks run first, and type generation is needed on a clean checkout.

### D19. CI on GitHub Actions
*2026-10-07*
- **Decision:** Runs on pushes and pull requests to `master`, with `npm ci` and no database secrets.
- **Why:** The build does not need a database, and the lockfile pins versions.

### D18. Health route failure
*2026-10-07*
- **Decision:** 503 with `{ ok: false }`; details are logged on the server only.
- **Why:** An unreachable database is a dependency being down, and errors should not leak.

### D17. Database URLs
*2026-10-06*
- **Decision:** The app uses the pooled connection string; the Prisma CLI uses the direct one. Local values live in `.env.local`.
- **Why:** Schema changes need a direct connection.

### D16. Prisma 7
*2026-10-05*
- **Decision:** The stable 7 line, not the 8 release candidate.

### D15. npm
*2026-10-03*
- **Alternatives:** pnpm; not worth the switch at this size.

### D14. Deploy with Vercel's GitHub integration
*2026-10-03*
- **Alternatives:** Docker on a container host.
- **Why:** No servers or images to manage.

### D12. LLM provider: Anthropic
*2026-10-03*
- **Why:** Familiarity. All calls will go through one client file, so switching stays cheap.

### D11. Sentry
*2026-10-03*
- **Why:** Adds error tracking alongside Vercel logs.

### D10. Playwright
*2026-10-03*
- **Why:** One or two full-flow tests on top of unit tests.

### D9. Hard cap on LLM spending
*2026-10-03*
- **Decision:** A monthly cap of a few dollars, with deterministic fallbacks past it.

### D8. Vitest
*2026-10-03*
- **Why:** Suits testing pure functions.

### D7. Auth.js
*2026-10-03*
- **Alternatives:** Hosted services such as Clerk.
- **Why:** Free, keeps users in our database, and avoids hand-rolled security.

### D6. Zod
*2026-10-03*
- **Why:** Checks untrusted data at runtime, which TypeScript types cannot.

### D5. Next.js App Router
*2026-10-03*
- **Alternatives:** Vite with a separate Node server (two deployments, no server rendering).
- **Why:** Server-rendered share pages and API routes in one deploy.

### D4. shadcn/ui with Tailwind
*2026-10-03*

### D3. Prisma
*2026-10-03*
- **Alternatives:** Raw SQL, Drizzle.
- **Why:** Common choice, and raw SQL stays available for special queries.

### D2. Neon
*2026-10-03*
- **Alternatives:** Supabase, Railway.
- **Why:** Works closely with Vercel.

### D1a. TypeScript, React, PostgreSQL
*2026-10-03*
- **Why:** The standard choices for this kind of app.

### D1. Auth in scope
*2026-10-03*
- **Decision:** Include sign-in and mock history, as later work.

---

## Open

- Whether AI calls also need a per-IP limit.
- Auth.js's current status.
