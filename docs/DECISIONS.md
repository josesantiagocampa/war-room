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

### D45. Trade verdict: chart value and persona tolerance only, up to 3 picks a side, counters later
- **Date / week:** 2026-12-21, Week 2
- **Question:** How does a CPU team decide whether to accept a trade offer?
- **Chose:** It accepts if the chart value it receives is at least its tolerance times the value it gives up: trade-happy 95% (from SPEC.md), best-available and needs-driven 100%. Each side sends 1 to 3 unused picks from the current mock. No counter offers yet.
- **Options considered:** 98% (Jose's first choice) and 105% for the two other personas. Counters in the first version. No limit on picks per side.
- **Why:** Jose first chose 98%, then moved to 100% (Claude's recommendation) after the chart swap showed that 98% let the user move up one spot for free. Counters later gets trades working sooner. The 3-pick limit covers realistic trades and stops many late picks buying a top pick.
- **Chart:** Jose chose the "2022 Rich Hill Draft Value Chart" from an image he supplied ("use this one"), picks 1 to 101. It replaces the `hill` column of nflverse's `draft_values.csv`, which had different values and an out-of-order pick 64. Jimmy Johnson's chart was also compared and not chosen.
- **Two picks to move up:** whoever receives the best pick in a trade must send at least 2 picks, so one-for-one swaps are illegal. Jose: "i feel like if youre trading up you need to trade at least 2 assets". Before this, a trade-happy team at 95% would give up pick 33 for pick 35 alone.
- **Claude's defaults, not Jose's choices:** team needs do not affect the verdict. No future-year picks.
- **Known effect:** neighboring picks on this chart are within 2% from about pick 33 on, but the two-pick rule stops the user from using that to move up for free.
- **Revisit if:** users can farm value from trade-happy teams' 95% deals, or offers feel too easy or too hard.

### D44. Claude writes all code; Jose makes the design decisions from Claude's recommendations
- **Date / week:** 2026-12-21, Week 2 start
- **Question:** Keep hand-writing `lib/draft/` and `lib/trades/` and filling `TODO(human)` pieces, or change the split so the project moves faster?
- **Chose:** Claude recommends on each design decision, Jose decides, and Claude writes all the code.
- **Options considered:** The previous split (SPEC.md "How I learn", old CLAUDE.md rules 1 to 3).
- **Why:** Jose: "i think it is better for me to just make the design decisions given your expertise and you just write the code. i want this project done fast."
- **Cost accepted:** Jose still has to explain this code in interviews without having written it. The quiz and the one-question check after a diff stay.
- **Revisit if:** Jose can't explain a part of the code, or wants to hand-write a piece again.

### D43. Board refresh from two outside lists; hide prospects with `active`, never delete; fix the lookup later
- **Date / week:** 2026-11-04, Week 1 (after V1)
- **Question:** How do we refresh `data/prospects.csv` from two new outside rankings, and what happens to board players that neither ranking has?
- **Chose:** Merged the current board, a 167-player ranking (list A) and a 100-pick mock draft (list B) by averaging each player's rank on the lists he appears in (ties broken by current board rank), then Jose adjusted the top by hand (Mestemaker and Mensah swapped, Manning to 20, Goosby, Echoles and Marsh up, Dante Moore down). 26 new players were added, plus Conner Weigman (6'3", 210, height and weight from Jose). Ranks run 1-177 with no gaps. The seven board players on neither list (Oyebadejo, Vonnahme, Ibirogba, Strong, Hoover, Evan Stewart, Chaplin) are `active = false`. Julian Sayin, the eighth, was set back to `active = true` after a saved mock showed his raw id on pick 64.
- **Amends D23:** the board was meant to change only at the end of the season; Jose updated it now. Reason not stated beyond wanting the refreshed order.
- **Options considered:** Dropping players from the CSV (does nothing: the seed never deletes, and D28 forbids deletes). Deleting them (blocked by the foreign key from mock picks). Keeping all 8 active (not chosen; Jose wanted them out of the pool).
- **Why:** Jose: "well i dont know if we should remove people. i wanted to remove them but i think past drafts would suffer." He chose `active = false` for the eight, then, after the bug: "lets do data fix for now but keep in mind the code fix. we will do that later."
- **Claude's defaults, not Jose's choices:** equal weight for all three lists, a player missing from a list is averaged over the lists he is on (no penalty), and the three-way match was by name only. Jose never answered the questions about weights or missing players. Julian Sayin and other board-only players keep their old rank as their only data point.
- **Known bug (accepted for now):** the mock page and the CPU need-dropping both read `getProspects()`, which returns only active players. A saved pick of an inactive player shows its raw id on the board, and that team's drafted-position lookup in `advance` returns undefined. Only Sayin was seen; the other seven were not checked against saved mocks.
- **Revisit if:** the lookup fix is done (name and position lookup over all prospects, active-only for who can still be picked; see TASKS.md), or any of the seven inactive players turns out to be in a saved mock.

### D42. Pick and CPU picks in one request, all or nothing (supersedes D40's "separate calls" and the click flow in D41)
- **Date / week:** 2026-11-04, Week 1 (task 12, step 2 design)
- **Question:** With `/pick` and `/advance` as two requests, a closed tab or a failed second call leaves the user's pick saved with a CPU team on the clock, and nothing on the page can move the draft again. How should the board avoid that?
- **Chose:** One endpoint saves the user's pick and runs the CPU picks up to the next user turn in a single transaction. If any part fails, nothing is saved, the user sees an error and retries.
- **Options considered:** Keep two endpoints and have the board notice a CPU-turn state and call `/advance` itself (works, but the database can still sit in the stuck state between the two requests). On a failed CPU run, keep the user's pick and report the failure (nothing lost for the user, but it brings back the stuck state and needs a retry path).
- **Why:** Jose: "roll everything back. It's this all or nothing approach I prefer. I wouldn't want to have my db stuck in the middle of the draft. Rather the user retry." Retrying is cheap because the RNG is seeded and the CPU picks are rebuilt from the saved picks, so a retry computes the same picks. Jose first thought a click handler calling two endpoints was one atomic operation; corrected: each request is its own transaction, so two requests can be left half-done.
- **No CPU picks after the user's pick:** the response is the same shape with only the user's pick. Jose: the board can tell "your turn again" because the team on the clock is checked against `userTeams` (every row already carries its `teamId`, so the response does not need to). No empty row means the draft is finished.
- **Cost accepted:** one request now takes as long as the pick plus up to ~25 CPU writes (D40's 15 s transaction timeout), and a failure makes the user choose again.
- **Also chose:** remove the `/advance` route (nothing would call it). Jose: "there is a difference between owning a pick, making a pick and advancing, no? I think deleting the endpoint makes sense." The CPU-run logic stays as a function in `lib/mocks.ts`. The merge is its own step, committed before the board.
- **Revisit if:** the request is too slow on Neon, or a trade endpoint (Week 2) needs the CPU picks to run without a user pick. A user who trades away the pick on the clock leaves a CPU team on the clock, so that endpoint must run the CPU picks itself.

### D41. Draft board: one page for ongoing and finished mocks, picks held in client state, refetch after any error
- **Date / week:** 2026-11-03, Week 1 (task 12)
- **Question:** How does the browser run a full mock against the four mock endpoints, and what does the link to a finished draft point to?
- **Chose:** A setup form (click teams, choose rounds, choose a named temperature) calls `POST /api/mocks` and goes to the mock's own page, keyed by the mock id. That one page serves both an ongoing and a finished mock; the shared link is its URL. The board is a client component that holds the picks in React state. A click calls `/pick` and merges `{ overall, prospectId }` into the state, then calls `/advance` and merges the new picks. `createMock` already runs the CPU picks up to the user's first turn, so the board never calls `/advance` before the first pick. On any error the board shows the message and refetches `GET /api/mocks/:id`, replacing the state. A mock is finished when no `MockPick` has a null `prospectId` (the same rule as D38's current pick); nothing is stored for it. The prospect list reaches the browser as props from a server component, not through a new endpoint.
- **Added by Claude at the Design checkpoint (accepted, no objection):** setup at `/new` and the mock at `/mock/[id]`; the mock page is a server component that reads the data directly and passes props; two build steps (1: `/new` and its form; 2: the mock page and the board); the mapping from temperature names to numbers is a `TODO(human)`.
- **Options considered:** An endpoint that returns the prospect list (an extra request and a loading state after the page loads, for a list that does not change during a draft). Refetching the whole mock after every response instead of merging (always correct, one more request each time; Jose preferred merging, with the refetch kept for errors, since a lost response would otherwise leave the page out of step with the server). A stored `completedAt` for a "completed on <date and hour>" line (needs a migration and a write in both `makePick` and `advanceMock`, since either can save the last pick; left out of the MVP). Blocking a left draft from continuing (needs statuses or expiry; today a draft just stays where it was and the link resumes it, which matches the spec's "resumable after a refresh").
- **Why:** Jose: the link to a finished draft is the same page, "a mock completed or not is the same mock, with the same id"; the page tells them apart by "no null picks"; on merging, "wouldn't that just be an append?" (corrected: all 101 rows exist from the start, so a merge fills in `prospectId` on existing rows). On props versus an endpoint he asked which was faster, and chose props after hearing that it saves a request. His first answers on 409 ("they try again") and on the player list ("from /prospects") were corrected: a stale pick gets 409 again if resent, so the browser reloads from the server; `/prospects` is an HTML page, not data.
- **Decided in Step 1:** the temperature is a slider from 0 to 1 in steps of 0.01 (Jose: "a volume-esque bar", labelled with a funny name of his choosing; Claude's default is the number until he fills `chaosLabel`). The user must choose at least one team: Jose first said "no team just returns a mock draft", then "lets do choose 1 team, i dont care". Allowing zero teams would mean changing `createMockSchema` and having `advance` run all 101 picks in one transaction. The start button is disabled while the request runs and stays disabled after a success (the page is navigating); it comes back after an error. The form holds five values: `selectedTeams`, `rounds`, `temp`, `submitting`, `error`. The new mock's id is read from the 201 response and used once to navigate, so it is not state. Jose first listed "the current pick and the available prospects" for the form; those belong to the board (Step 2) and are computed from the picks, not stored.
- **Known gap:** D31 says `temp` is an Int from 1 to 100, but `createMockSchema` accepts a number from 0 to 1. The form follows the code; D31 needs a line.
- **Revisit if:** users want to know when a draft finished (add `completedAt`), anyone besides the creator should not be able to pick for a mock (auth, Week 2), or the refetch after errors feels slow.

### D40. Pick and advance endpoints: separate calls, a 409 for stale requests, and a guard built into the write (separate calls superseded by D42: `/advance` removed, `/pick` also runs the CPU picks)
- **Date / week:** 2026-11-02, Week 1 (task 11)
- **Question:** How do the user's pick and the CPU picks reach the database, and how does the server refuse a double click or a pick made out of turn?
- **Chose:** Two endpoints, `POST /api/mocks/:id/pick` (saves the user's one pick) and `POST /api/mocks/:id/advance` (loads the saved picks, calls `advance`, saves only the new CPU picks). The browser calls `/pick`, then `/advance` (option B). A stale or wrong-turn request gets 409 `CONFLICT`: the request is well formed but conflicts with the current state (the current pick is the first `MockPick` with a null `prospectId`, D38). The guard sits inside the write: a conditional `updateMany` on `{ mockId, overall, prospectId: null }`, and a `count` of 0 means someone else got there first, so the code returns 409. The database does not raise an error for a write that matches no rows; the code has to check the count. `/advance` only fills empty picks, so calling it again is safe.
- **Added by Claude at the Design checkpoint (accepted, no objection):** three steps to keep each diff small (1: the `CONFLICT` code, a pure `checkPick` in `lib/mock-pick.ts` and its tests; 2: `/pick`; 3: `/advance`); `checkPick` is pure so the 409 rules can be tested without a database; one `TODO(human)` for mapping each rejection reason to a status and message.
- **Options considered:** `/pick` also running `advance` in the same request (option A: one call for the browser, but the task list names two endpoints and Jose chose B). Checking the pick first and writing afterwards (two requests can both pass the check before either writes). A stored `Mock.currentPick` to compare against (dropped in D38; the null `prospectId` does the same job with one source of truth).
- **Why:** Jose: "B is fine"; for a stale request, "pick 7 but current 8 is 409, no? its not the current state"; and that a second simultaneous request would see the pick no longer null and be rejected. His first answer on option B ("the draft breaks since we would be stuck in a pick that was already done") was corrected: if `/advance` never arrives, the next pick is a CPU team that has not picked yet, and a retry finishes the job. That is why `/advance` has to be safe to call again.
- **Decided in Step 1 and 2:** "not your team", "prospect already taken" and "wrong turn" are all 409 `CONFLICT` with distinct messages (Claude finished `rejectionToError` at Jose's request; "not your team" stays 409 until auth). A prospect id that does not exist, or is inactive, is 404 `NOT_FOUND` with `field: "prospectId"` so the browser can tell it from a missing mock. Jose: "banana is a new error, no?", then "the thing you asked for isnt there"; he wrote `prospectRejection`, Claude corrected the status (he had paired 409 with `NOT_FOUND`) and added `field`. The conditional write needs three conditions: `mockId` and `overall` (together the primary key; `overall` alone repeats in every mock) and `prospectId: null` (the actual guard). Jose first listed only `overall` and the team. No `$transaction` around it: one `updateMany` is already atomic. `checkPick` runs before the prospect lookup, so a stale request is told "wrong turn" (reload the board), not "player taken" (choose another), which would send the user to pick again for a pick that is no longer theirs. Checked by hand with `curl.exe`: banana 404, wrong overall 409, valid pick 200, repeat of the same pick 409 `wrong_turn`.
- **Known gap:** the `count === 0` branch (two simultaneous requests) has no automated test; it needs a real database. A `/advance` and `/pick` write of the same prospect at nearly the same moment is also not guarded: the conditional write protects a row, not a prospect, and only the primary key of `MockPick` (mockId + overall) is unique today. Rare in practice (`/advance` only fills CPU rows, `/pick` only fills the user's row), so left open; a unique index on (mockId, prospectId) would close it.
- **Step 3 (`/advance`), 2026-11-03:** Jose: if it is already the user's turn, reject with a 409 ("until we do pick again"). After a lost response the picks are still saved under the mock id, so the browser reloads with GET. A lost race inside the batch throws, which rolls back the picks that request already wrote (his answer: "throw since the count is not true"). Chosen by Claude when Jose asked for the answer: `advanceMock` runs its own query that selects the seed, so `getMock` and the GET route never carry it; the response holds only the new picks (`draft.slice(saved.length)`); the race error is a private class so the route can tell a 409 from a 503; the transaction timeout is 15 s because of ~25 sequential writes. Jose's source list for `advance`'s inputs had `userTeams`, `seed` and `settings` as constants; corrected: they come from the mock (`userTeams`, `seed`, `temp`) plus the default settings constant.
- **Revisit if:** the browser making two calls per pick feels slow or fails often (switch to option A), or auth arrives in Week 2 and "not your team" becomes a 403.

### D39. Put the live link on the resume now (prospect board and API), before Tasks 11 and 12
- **Date / week:** 2026-11-02, Week 1 (between tasks 10 and 11)
- **Question:** Should the resume carry the Vercel link now, when it only shows the prospect board and the API, or wait until Task 12 makes the draft playable?
- **Chose:** Put the link on the resume now. The production address stays the same and every push to `master` redeploys it, so the link improves by itself as Tasks 11 and 12 land. Before the resume goes out: replace the Create Next App home page, get a working `DATABASE_URL` into Vercel (the pooled URL was rejected, see D38 and TASKS.md item 10), and check `/api/health` on the production address. The resume is updated again only for big features (AI trades and later).
- **Options considered:** Waiting until Task 12, which is what D32 planned ("applying with the link as soon as Task 12 works"). It loses a week or more of applications, and the link is the same either way.
- **Why:** Jose: "the link will be updating by itself as i commit, in a day or 2 of locked in the project would be clean," and the resume bullets stay the same, so the only later update is for the AI trades.
- **Added by Claude (accepted):** copy the address from the Vercel project's Domains section, not a per-deployment URL (that one is a frozen snapshot); CI does not gate the Vercel deploy (Weekend 0 quiz Q1), so a bad push to `master` goes live and risky work should go on a branch with a preview URL; the bullets should claim only what exists on the day they are sent (engine, API, database, CI and deploy), and the 409 stale-pick guard or the playable draft are added to them when Tasks 11 and 12 ship; the home page and README carry an "in progress" status line so a visitor today is not misled.
- **Not decided yet:** the exact home page text and README lead (Jose is to give his approach first).
- **Revisit if:** The plain prospect-board link gets no responses (the same trigger as D32), or a broken deploy is seen by a visitor.

### D38. Create and read endpoints: the user sends rounds, temp and teams; one transaction writes the mock and a row for every slot
- **Date / week:** 2026-11-01, Week 1 (task 10)
- **Question:** What does `POST /api/mocks` take and save, what does `GET /api/mocks/:id` return, and how do we avoid a half-built mock?
- **Chose:** The user sends `rounds`, `temp` and `userTeams` (the teams the CPU will not pick for). The server fills in `id`, `createdAt`, `seed` (a random number it picks once and stores, D31 and D35), `orderAsOf` and `currentPick`. `Mock` gets a new field `userTeams String[]` (settles the "still open" note in D31); the ids are checked with Zod because Postgres cannot check them. `temp` changes from `Int` 1 to 100 to `Float` 0 to 1, so it matches `PickSettings.temperature` with no conversion (this reverses part of D31). Needs are not stored or updated: `advance` derives them from the picks (D37). `POST` writes one `MockPick` per slot (up to `rounds`), with `prospectId` null for slots not yet picked; `advance` fills in the first ones. The `Mock` row and every `MockPick` row are written in one database transaction, so a mock exists completely or not at all. `GET` returns the `Mock` and its `MockPick` rows in order; the first null `prospectId` is the current pick. Step order for `POST`: validate with Zod, generate the seed, read slots, teams and prospects, run `advance`, then one transaction for all the writes. Every error response has one shape: `{ "error": { "code", "message", "field"? } }`, with `field` only when one input is at fault (Jose chose this one over a bare `{ "error": "text" }`; see below).
- **Added by Claude at the Design checkpoint (accepted, no objection):** Zod checks (`rounds` 1 to 3, `temp` 0 to 1, `userTeams` non-empty and every id a real team); status codes 201 on create, 400 for a bad body, 404 for an unknown id; three steps to keep each diff small (schema and migration, `POST`, `GET`); read the route handler docs in `node_modules/next/dist/docs/` before writing any code.
- **Options considered:** Writing the `MockPick` rows after the transaction (his first answer; a crash between the two writes leaves a mock with no picks, which is the half-built state the transaction exists to prevent). Putting the reads and `advance` inside the transaction (reference data does not change mid-request and `advance` is pure, so it would only hold the transaction open longer). Checking the row count of the picks against the draft length on read (his first idea; it finds a broken mock after the fact and does not prevent one). Keeping `temp` as `Int` 1 to 100 and dividing by 100 when calling `advance` (the D31 option).
- **Why:** Jose: the user picks `rounds` and `temp` and which teams are theirs; the server fills the rest. Why one row per slot: "maybe 101 mockPicks and 15 up are NULL?", which fits the nullable `prospectId` he put in the schema. Why `temp` is now a Float: he agreed when Claude pointed out the `Int` could not hold 0.5, before D31 was in view; when D31 was shown he chose "Reverse D31: Float 0 to 1" and gave no further reason (not stated). Why `userTeams` is a `String[]`: "store teams the user will manually choose from, no?" (it matches `advance`'s `userTeams: string[]`; the tradeoff of no foreign key is Claude's point).
- **Error shape (2026-11-02):** Jose first said "idk" when asked for the JSON of a bad body and a missing mock; Claude explained why one shape exists (the browser handles every failure in one place) and offered two: a bare message, or an object with `code`, `message` and `field`. He chose the object: "B, no? more specific." The point that a `code` lets Task 11 tell a stale pick (409) from a bad body without parsing text is Claude's. The raw server error never goes in the body; it goes to the log.
- **Who wrote what (2026-11-02):** at his request ("can you write it? later you can test me on the code so i know 100% of it") Claude wrote `lib/api/errors.ts`, `lib/mocks.ts`, `app/api/mocks/route.ts` and `tests/mocks.test.ts`, including the `POST` failure path: any error from `createMock` is logged and answered with 503, code `UNAVAILABLE` (new, added to `ErrorCode`) and a retry message, with no raw error. The 503 follows his Weekend 0 answer and `app/api/health/route.ts`; the exact message is Claude's. He asked to be quizzed on this code later.
- **`GET` returns ids only (2026-11-02):** the picks come back with `prospectId`, not the player's name, position or school. Jose chose the browser doing the lookup ("the browser, no? idk what is better honestly"): the board needs the whole prospects list anyway to show who is still available, so one list gives both. Claude's points: the Task 12 page can read prospects on the server like `app/prospects/page.tsx` and pass them down, so no second endpoint; the alternative was a Prisma join (`include: { prospect: true }`) repeating player details in each pick. An unknown id gets 404 `NOT_FOUND`.
- **`Mock.currentPick` is dropped (2026-11-02):** the current pick is the first `MockPick` with a null `prospectId`; one source of truth, as in D37. Jose: "drop it, no? idk." His first reasoning was that a crash would leave the previous pick and the draft could just reset; Claude pointed out that writes happen in one transaction, so a crash saves both or neither, and that spotting a stale number means reading the picks anyway. Claude also raised a reason to keep it (a stale-request guard in Task 11 could compare against `Mock.currentPick`); with it dropped, the guard can instead require the row's `prospectId` to still be null. Needs a migration and a change to `createMock`.
- **Not decided yet:** nothing open for Task 10 except how Task 11 builds its 409 guard.
- **Revisit if:** The `String[]` of team ids causes bad data in practice (switch to a relation), or writing up to 101 rows per `POST` is too slow on Neon.

### D37. Draft advance logic: a CPU-only loop whose source of truth is the list of picks
- **Date / week:** 2026-10-29, Week 1 (task 9)
- **Question:** How does the server run CPU picks until the user's turn or the end of the draft, with the same seed and the same user actions always giving the same draft?
- **Chose:** `advance` is only the CPU part. The user's click is the endpoint's job (Task 11): it adds the user's pick, then calls `advance`. A pick is `(overall, prospect id, team)`. The pool and each team's current needs are not stored or returned; both are derived from the picks (pool = all prospects minus the picks made; current needs = original needs minus the positions that team already drafted). Per CPU pick, `advance` builds its own generator with `createRng(seed, overall)`. Inputs: the picks made so far, all prospects, the teams (needs and persona), the pick-ownership list, the user's teams, and the seed. It loops while `picks.length` is less than the number of slots and the next pick's team is not one of the user's teams. It returns the whole draft (no pool). Working variables are local to the function, not globals. Jose writes it in `lib/draft/advance.ts`.
- **Added by Claude at the Design checkpoint (accepted, no objection):** the endpoint saves only the picks after the length it started with; if the next pick is already the user's, the draft comes back unchanged (covers two picks in a row); inputs are never mutated; an optional last `settings` parameter passed on to `choosePick` (temperature will be stored on `Mock`, Task 10); throw if the picks are not in order from pick 1 or a pick's team does not match its slot; files `lib/draft/advance.ts` and `tests/advance.test.ts`.
- **Options considered:** Event-based programming, or separate CPU and user functions calling each other (his first idea; a request cannot wait for a person, so the user's turn is a new request). Keeping only the pool as state (loses who took whom and at which pick, and the needs). Keeping the needs in a global (he meant a variable outside the loop but inside the function, which is what we chose; a true global leaks between requests and tests). Receiving a finished `rng` (the server has no generator left from the previous request, see D35). Returning the pool too (two copies of the same fact can disagree: his words, a player could be drafted twice or a pool player could not be drafted). Writing only the last pick (the loop makes many new picks per call, so the rest would be lost).
- **Why:** Jose: the pool is prospects minus the draft; the draft is over when there is no pick 102, "101 and thats it. its the length of the csv"; a team's need is dropped if its list of picks already holds that position; the user's turn is found by checking whether the pick's team is in the user's list. He chose the prospect `id` in a pick, and noted the UI still needs name, position and college (a lookup in the prospects input or a database join).
- **Floated, not decided:** a 1-round mock (32 picks) next to the 3-round mock (101). Not in the MVP (D32). If wanted, the pick-ownership input already sets the length, so `advance` needs no change; whether `Mock` stores a rounds setting is to be checked in Task 10.
- **Not decided yet:** the exact return type (Jose said "the entire draft"; how the endpoint finds the new picks is Claude's proposal above), and his list of tests.
- **Revisit if:** Recomputing the pool and needs on every pick gets too slow (not expected at 101 picks), or trades change who owns a pick mid-draft in a way the pick-ownership input cannot express (Week 2).

### D36. CPU pick scoring: inverse-rank score, persona as a need multiplier, additive noise, hard cap on how far a prospect can fall
- **Date / week:** 2026-10-27, Week 1 (task 8)
- **Question:** How does a CPU team choose a prospect, so that drafts are predictable early, get chaotic around pick 15, and still vary from seed to seed?
- **Chose:** For each available prospect, score = `1 / boardRank`, times a need multiplier if the prospect's position is in the team's needs, plus noise scaled by one draft-wide temperature. The persona decides the size of the multiplier (`BEST_AVAILABLE` small, `NEEDS_DRIVEN` large); if no prospect matches a need nothing is boosted and the best score wins, so no separate fallback rule. Hard cap: a prospect with `boardRank` r must be picked by overall pick `ceil(2.5r + 1)`; if several are overdue, the best `boardRank` goes first. The function takes the available pool, the team, the overall pick number, and an `rng` function the caller built with `createRng`; it returns one prospect and never changes the pool (the caller removes the pick). Jose writes it in `lib/draft/`.
- **Added after he started writing (same day): a QB discount, not a filter.** A QB on a team that does not list QB as a need gets a multiplier below 1 ("the Chiefs drafting Arch Manning": a backup QB rarely plays). The path to it: he first listed QB, RB and OT and called it a hard rule ("teams can trade"); then said it should be QB only ("RB" was undercut by his own Charbonnet example, a 2nd-round RB for a team with a good starter) and for all three rounds; then Claude showed that only 5 teams (ARI, CLE, MIN, NYJ, PIT) list QB while 12 QBs sit in the top 104, so a hard block would collide with the cap, and he chose "a weight instead of hard block". Each prospect now gets one multiplier from (team, position): above 1 for a need, below 1 for an unneeded QB, 1 otherwise. A multiplier `d` on `1 / boardRank` makes rank r behave like rank r / d. **QBs are exempt from the cap** ("unique position compared to the rest of the league"). Open: the discount value (he has not said where an unwanted rank-8 QB should land); the cap applies to every other position.
- **Starting numbers (guesses, tune after running):** need multiplier 1.5 for `NEEDS_DRIVEN` (Jose: "divide the rank" by 1.5), 1.1 for `BEST_AVAILABLE` and 1.3 for `TRADE_HAPPY` (Claude's guesses); `TRADE_HAPPY` stays in `teams.csv` and gets its own entry between the other two, so no team data is lost (Jose's wish: "remember which teams were trade happy"; his own idea was to split them half and half); unneeded-QB multiplier 0.5, `noiseScale` 0.1, temperature default 0.5 (Claude's guesses). Temperature is meant to be a 0 to 1 user setting (Jose); if so it must be stored on `Mock`, which is a Task 10 schema change.
- **Who wrote what:** at his request ("can you write the formula? we already have it all") Claude wrote the types, the settings object, `scoreProspect` and `deadlinePick` in `lib/draft/pick.ts`. The body of `choosePick` (overdue check, the draw order, picking the winner, the empty pool) is left for Jose.
- **Board note:** several QBs (including Arch Manning) may return to college; he will set `active` false and re-seed (D33), no code change.
- **Multiplier over filter, confirmed:** he first wrote persona as a filter on the sorted list ("while position is not in needs: continue"), said "i dont know" which to use, then agreed with Claude's opinion that talent usually beats need at the top and need only breaks near-ties further down, and that this "matches the inverse" (a multiplier on `1 / boardRank` barely moves the top and moves later picks a lot). The football reasoning about the gap was Claude's; he agreed with it.
- **Jose's reasoning:** `boardRank` is the most important factor; predictable early picks and chaos around pick 15 come from the inverse formula (score gaps shrink down the board, so the same noise matters more there). The cap came from his example of a stupid draft (the consensus #1 falling to 7). He first said persona applies after ranking ("needs-driven takes the first one that matches a need") and then switched to a multiplier inside the score. He moved the cap constant from `2r + 1` to `ceil(2.5r + 1)` himself.
- **Claude's proposals, shown at the Design checkpoint and accepted without objection:** noise is added, not multiplied; prospects are scored in `boardRank` order so each always gets the same random draw, which keeps same seed, same draft true whatever order the pool arrives in; temperature, multipliers and cap numbers live in one named settings object; tests for no duplicate picks, a need jumping ahead of a slightly higher-ranked prospect, an overdue prospect always taken, temperature 0 being pure chalk, and same inputs giving the same pick.
- **Options considered:** Persona applied after ranking (first idea; the multiplier already encodes the need, so a second rule would double-count). The function building its own generator from seed and pick (a test could not force zero or maximum noise); it receives the generator instead. One shared noise number for all prospects (adding the same number to every score never changes the order). Fixed cap `2r + 1` (replaced by 2.5 by Jose).
- **Why:** Jose, on receiving the generator: "i think it receives it, no? idk whats better" (the testing reason is Claude's). Jose's other reasons: not stated.
- **Not decided yet:** what `TRADE_HAPPY` does in pick scoring (trades are not in the MVP, D32); the actual temperature and multiplier values (tune after it runs).
- **Revisit if:** Mock drafts look too strict or too loose at the top of the board (retune the cap), or the cap ends up deciding more picks than the score does.

### D35. Each pick gets its own random generator, built from the mock's seed and the pick number
- **Date / week:** 2026-10-27, Week 1 (task 7)
- **Question:** How do CPU picks get random numbers that are the same every time for the same mock, even though the draft is advanced across separate requests?
- **Chose:** Store only the seed (already on `Mock`, D31). For each pick, build a fresh generator from (seed, pick number), draw as many numbers as that pick needs, and throw it away. The generator only returns numbers in [0, 1); choosing the prospect is the scoring function's job (task 8). No random numbers are stored anywhere. Jose writes it in `lib/draft/`.
- **Claude's proposals, accepted without objection:** mix seed and pick into one number with a small integer hash rather than `seed + pick`; the shape is `createRng(seed, pick)` returning a function that gives the next number on each call (a closure); use a well-known small algorithm such as mulberry32 rather than an invented one; tests for same inputs giving the same sequence, a different pick or seed giving a different one, and every value in [0, 1). The exact names and algorithm are not final until Jose writes it.
- **Who wrote it:** Jose drafted `mix` and a version that called `mix` on every draw, then asked Claude to write it ("i wanna know how you do it"; this overrides the usual hand-written rule for `lib/draft/` for this file only). Claude chose option B: `mix` runs once to build the starting state (MurmurHash3's finalizer), then mulberry32 runs unchanged, so the proven scrambler stays intact. Reason: a homemade scrambler cannot be judged by reading it. Jose did not choose between his version and this one.
- **Options considered:** Seed alone, with request 2 starting a fresh generator (every request would replay the same numbers from the start). Storing a draw counter or the generator's internal number on the `Mock` (a second copy of the truth to keep in sync, like a stored `currentPick`). Pre-generating a queue of numbers (needs a count up front and something to store it in). Keeping state in a cache (Jose's first idea; serverless instances do not share memory, so state lives in the database, see the Revisit notes).
- **Why:** Jose: the seed plus the current pick is enough, and the seed is kept as mock metadata. Claude's point: with a generator per pick, a retried request, a 409 re-send or a pick the user made themselves cannot shift the numbers for later picks. Jose's other reasons: not stated.
- **Revisit if:** One pick needs far more numbers than the generator can supply without repeating, or neighboring picks look correlated in the tests.

### D34. Pages that read the database render on every request
- **Date / week:** 2026-10-27, Week 1 (task 6)
- **Question:** Should the prospects page be built once at deploy, or rendered when someone visits?
- **Chose:** Render on every request: `export const dynamic = "force-dynamic"` in `app/prospects/page.tsx`. The query lives in its own function, `getProspects()` in `lib/prospects.ts`, which hides inactive players (D28) and orders by `boardRank`. The page is a server component; nothing on it needs a client component.
- **Errors:** One app-wide `app/error.tsx` (a client component, because error boundaries must be) shows the failure screen with a "Try again" button (`retry()`) for any page that throws; the visitor never sees the raw error. An empty prospects table is also thrown as an error rather than shown as a message, because a visitor cannot fix it and it should be logged for Jose. The screen says the problem is on our side and may be temporary, and shows `error.digest` as a "Reference" line (Jose added it) so a visitor's report can be matched to the server log. Tested 2026-10-27 with a broken `DATABASE_URL`: the visitor saw only the generic message and the digest, and the dev terminal showed the full Prisma error (P1010, access denied) with the same digest.
- **Options considered:** Catching the error inside the page and rendering a message there. A friendlier "No prospects loaded yet" message for the empty case (more precise, but nothing is logged). Build once at deploy (Jose's "otherwise" branch: close the app for updates and rebuild). Next.js does this by default when a page uses no request data, so the query would run during `next build`.
- **Why:** Jose: "if these are live, then we render on each request to get the latest players and draft order." D29 dropped the idea of closing the app, and the seed changes the database without a deploy, so a page built at deploy would show old data until the next one. Tested on 2026-10-27: with the line removed and no `DATABASE_URL`, `next build` failed on `/prospects` with ECONNREFUSED (Jose had guessed it would pass with an empty list); with the line, the build passes and the route shows as dynamic.
- **Revisit if:** The page gets slow or the database bill grows (caching with `use cache` or `unstable_cache` is the next step), or Cache Components gets enabled in `next.config.ts` (the rules change).

### D33. The CSVs are the source of truth; the seed upserts, never deletes, and checks the whole dataset first
- **Date / week:** 2026-10-27, Week 1 (task 5)
- **Question:** When the CSVs change, how do the changes reach the database, and what happens to rows already there?
- **Chose:** `data/*.csv` are the source of truth. `npx prisma db seed` (`prisma/seed.ts`) reads them, checks each row with Zod (valid enum values, numbers, `active` exactly `true` or `false`), then runs Jose's `validateData` across the whole dataset (a team's three needs are different; no duplicate ids in `teams.csv` or `prospects.csv`; no duplicate `overall` in `draft-order.csv`). All three tables are then written in one transaction with `upsert` (create if missing, update if present), teams first because draft slots point at them. The seed never deletes. The transaction timeout is raised to 120 seconds, because Prisma's default of 5 seconds expired during the first run. The seed uses `DATABASE_URL_UNPOOLED` (D17). A team with no pick in the first three rounds is allowed, so there is no check for it.
- **Options considered:** Edit rows in the database after the first load and use the CSV only once ("leave the old row alone, look at the db before every draft", Jose's first answer; rejected because `active` and the draft order live in the CSV). Wiping and reloading (rejected: D28, prospects are never deleted). Letting Postgres report problems (the foreign key and primary key do catch some, but `upsert` hides duplicate ids because the second row just overwrites the first). The array form of `$transaction` (failed on the 5 second limit).
- **Why:** Jose: "then we look at the csv since it's the one that holds the active stuff as well as the draft order." On checks: duplicate ids matter because, with upsert, the database cannot catch them; he reasoned that "a team might not have a pick in the first 3 rounds ... pretty rare but can technically happen." Claude's points: Zod cannot see across columns or rows, and a clear message naming the file and row beats a database error halfway through writing.
- **Revisit if:** Board ranks need rules in the seed (D30 promised a duplicate-or-missing-rank check; not written yet), the seed gets too slow for the timeout, or `draft-order.csv` teams should be checked against `teams.csv` before writing (optional, not added).

### D32. MVP scope: draft only (Tasks 5 to 12), everything else after launch
- **Date / week:** 2026-10-12, Week 1 (planning, after task 3)
- **Question:** What is the smallest version worth putting on a resume, given the Nov 1 target?
- **Chose:** The MVP is Tasks 5 to 12: a complete 3-round mock draft against seeded CPU teams, deployed on Vercel. Trades, LLM messages and personas talking, grades, auth, the share page, Sentry and Playwright come after launch. Proposed by Claude and accepted without objection: aim to finish Tasks 5 to 12 by about Oct 25 (a trigger date: if Task 9 is not done by then, trim the UI before the engine), a short README with the live link and one screenshot after Task 12, and applying with the link as soon as Task 12 works.
- **Options considered:** B, draft plus code-only trades (shows the "code decides" design, but adds a second hand-written module, `lib/trades/`, and is riskier in 19 days). C, draft plus grades (a more finished result, little extra engineering). Both can still be added after launch, so neither was lost permanently.
- **Why:** Jose: the goal is a React/TypeScript project with the modern stack on his resume and a deployed project people can click; "the goal is to have the MVP, add a resume entry with the link, maybe post about it on LinkedIn, and then continue." He has no job and applies now, and the project is not a hard stop after launch; his stated cost is updating the resume as features arrive. Claude's point (not a stated reason of his): write the resume bullet about the architecture, not a feature list, so it stays true as features are added.
- **Amended 2026-10-27:** the Oct 25 trigger passed with no MVP task done; Task 5 (migration and seed) finished on Oct 27. No new target date has been set; Nov 1 is no longer realistic for the full MVP.
- **Revisit if:** Tasks 7 to 9 take much longer than a week, or the draft-only link turns out to look too plain to get responses.

### D31. Mock fields: uuid id, `temp` from 1 to 100, a seed per mock
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** Which fields does a Mock hold, and what types?
- **Chose:** `id` is a uuid (`@default(uuid())`). `createdAt` is set by the database. `rounds` is an Int (1 to 3). `temp` is an Int from 1 (chalk) to 100 (chaos), named after LLM temperature; the range is checked with Zod when the mock is created (Task 10), not in the database. `seed` is an Int, random for each mock. `currentPick` is in D26. Which teams the user controls is left out for now and is still open. `userId` waits for auth.
- **Options considered:** `cuid()` (shorter than a uuid, no strong difference). A short slug like `abc123` generated in code, as SPEC.md first described (not chosen; it needs collision handling). `temp` as a Float from 0 to 1 (Jose first said 0 to 1, then chose 1 to 100, which fits an Int). A database CHECK constraint for the range (possible, Prisma's schema can't express it, not needed). Chalk or chaos as an enum (Jose chose a dial).
- **Why:** Jose: "uuid is universal." On `temp`: "1 to 100 ... lets call it temp since its like temperature for LLMs." The seed is stored so every request can rebuild the same random generator; Jose first said he would not want a mock to play out the same every time, and Claude explained that each mock gets its own seed, so different mocks differ and one mock stays consistent with itself (for tests and reruns). Jose accepted that without comment.
- **Revisit if:** A full uuid in the share URL is a problem for sharing, or the scoring code needs a different scale for `temp`.
- **Amended 2026-11-01 (D38):** `temp` becomes a `Float` from 0 to 1, and `Mock` gets `userTeams String[]`.

### D30. Schema shape: enums, needs as a list, no unique rank
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** How are positions, personas and team needs typed in the schema, and what is unique?
- **Chose:** `Position` is a Prisma enum (QB, RB, WR, TE, OT, IOL, DL, EDGE, LB, CB, S). `Persona` is an enum (BEST_AVAILABLE, NEEDS_DRIVEN, TRADE_HAPPY), and the persona values in `teams.csv` were renamed to match. `Team.needs` is a list of `Position` (`needs Position[]`), in priority order. `teams.csv` keeps its `need1,need2,need3` columns and the seed script will build the list (Claude recommended this; Jose asked about a single list column and did not say otherwise). Height and weight are required on Prospect. `boardRank` and `name` have no `@unique`; the seed script will check the CSV for duplicate or missing ranks before it writes anything. `DraftSlot` uses `overall` as its key, `asOf` is a `DateTime`, and `round` is a stored column.
- **Options considered:** `position` as plain text (Jose: "maybe have a set of selections"; the enum is the usual approach). Hyphens kept in persona values with a mapping (rejected). Three need columns or a separate needs table in the database. `@unique` on `boardRank` (rejected, see Why). `@unique` on `name` (adds nothing; the slug id is already unique). Negative ranks for hidden players (see D28).
- **Why:** Jose: renaming the CSV is "easier and more consistent." Needs: "can't we just have needs = [] and it be a list of 3?" Required height and weight: "public knowledge for virtually all big prospects" (this reverses the optional fields in D21). Unique rank: weekly re-ranking swaps two players, and a unique column rejects the first of the two updates; Jose: "if that's an issue then no unique." Claude's addition: the swap fails because it leaves a moment with two equal ranks, which is an invalid intermediate state, not a race.
- **Revisit if:** A position or persona is added (needs a migration), duplicate ranks slip past the seed check, or a single list column in the CSV proves easier to maintain.

### D29. Weekly updates; mocks in progress may see new ranks; resuming a refreshed mock is kept
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** What happens to a mock in progress when the board or needs are updated?
- **Chose:** Data is updated once a week, on Tuesdays, and a mock running at that moment may see the new ranks ("ranking updated every Tuesday, deal with it"). The pick order cannot change under a mock, because each mock holds its own copy (D27). Resuming a mock after a refresh is kept, as long as it is easy (it needs no schema change).
- **Amended 2026-10-27:** the prospect board will be updated only at the end of the season (D23), so mid-mock rank changes should be rare. The Tuesday rule still covers the weekly draft-order and needs updates.
- **Options considered:** Closing the app for a maintenance window (Jose's first idea; he moved to the Tuesday rule). Dropping resume (Jose: PFF's simulator restarts on refresh).
- **Why:** Jose: mocks last minutes, not days (Claude agreed its weekend example overstated this). The share URL matters most for finished mocks. Claude's point, accepted: the share page needs mocks loadable by id regardless, and the stale-pick guard (409) is useful with or without resume, because of double clicks and retries.
- **Revisit if:** Users report odd CPU behavior from mid-mock updates, or resume turns out to be hard.

### D28. References to shared tables; prospects are never deleted; `active` flag
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** How do mock picks refer to prospects and teams, and what happens to a prospect who withdraws?
- **Chose:** `MockPick` points at `Prospect` and `Team` by foreign key. Prospects are never deleted: ranks change and new players are added. A boolean `active` on Prospect marks who is available to new mocks; every row is `true` now, and a player who does not declare gets `false`. The column is in `data/prospects.csv` too, so the CSV stays the single source of truth. The seed script must update existing rows rather than wipe and reload (Task 5). Deletes are Restrict: `MockPick.prospect` is `onDelete: Restrict`, and mocks are never deleted, so the default Restrict on `MockPick.mock` stays.
- **Options considered:** Copying prospect and team data into every mock (about 150 prospect rows plus 32 teams per mock; not chosen). Negative ranks to hide withdrawn players (Jose's first idea; rejected after Claude explained the problems of a sentinel value: every query must remember the rule, the real rank is lost, and unique ranks 1 to N break). `active` only in the database (rejected). SetNull on the prospect link, which is Prisma's default for an optional relation (rejected: a delete would silently blank picks, against the never-delete rule).
- **Why:** Jose: "foreign keys is probably the easiest option ... i just won't delete any player from prospects, ill just change their rank and add new players." He accepts that rank and position edits show through to old mocks ("that's fine"; the stored grades do not change). On `active`: "sure we can do an active column ... later on some will not declare"; in the CSV because "it's not like it hurts me to add it." On deletes: mocks are never deleted ("no reason to"); Restrict for prospects.
- **Revisit if:** Rank or position changes in old mocks start to matter (for example for "rerun with the same settings"), a cleanup job for old mocks is added, or the board needs real history.

### D27. Mocks own copies of the pick order (`MockPick`); `DraftSlot` is a template
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** What does a mock store of the draft order, and what happens when the order is updated later?
- **Chose:** `DraftSlot` is the seeded template (`overall`, `round`, `teamId`, `asOf`). When a mock is created, it gets its own rows in `MockPick`, copied by value: `mockId`, `overall`, `round`, `teamId` (the current owner, changed by trades) and an optional `prospectId` (empty until the pick is made). The key is `mockId` plus `overall`. A mock with N rounds copies only the slots up to round N, and it is finished when none of its picks is empty. `Mock.orderAsOf` records which version of the order it was copied from.
- **Options considered:** A mock that points at the shared `DraftSlot` rows (rejected: re-seeding changes them, so the mock is not frozen). One table for both, with an optional `mockId` (rejected: every column in a composite key must be non-empty, so template rows could not share the table). `asOf` repeated on every `MockPick` (not chosen; all of a mock's rows would hold the same value).
- **Why:** Jose: "each mock can live in perpetuity as a copy of that specific moment in time ... like taking a picture of a building before it got demolished"; value copies, not reference copies. He first said the mock "points to the draft slot," which contradicted this, and corrected it when asked where the chosen prospect lives (on the mock's own row). Putting the date on the Mock matches his first bullet ("metadata like time to distinguish between older and newer draft order"); the placement on `Mock` was Claude's proposal and Jose said "add the date." The round-based copy and the finish rule were Jose's idea (a round column per row), with Claude's tidy-up.
- **Revisit if:** Copying 101 rows per mock becomes a cost, or the UI needs to show where a traded pick came from (D24).

### D26. The Mock stores the current pick number
- **Date / week:** 2026-10-12, Week 1 (task 4)
- **Question:** How does the server know whose turn it is: store the current pick number on the Mock, or work it out by finding the earliest slot with no prospect?
- **Chose:** Store a current-pick number on the Mock.
- **Options considered:** Deriving it from the mock's slot rows with a query for the earliest empty slot (rejected by Jose, see Why).
- **Why:** Jose: finding the earliest empty slot "means I have to iterate until I found that slot", while a stored number is a direct lookup. Claude noted that a database query finds that slot without a loop in app code and 101 rows is instant, so speed was not the deciding factor; Jose kept the stored number. The cost, which Claude raised: the number is a second copy of the truth, so every pick must update the slot and the number in the same transaction or they can disagree. The stale-request guard (409) compares the pick number a request carries against this stored number inside that transaction.
- **Revisit if:** The number and the slots ever disagree in practice, or the extra write per pick becomes awkward.

### D25. Needs and personas: ordered needs, one persona per team
- **Date / week:** 2026-10-10, Week 1 (task 3)
- **Question:** How is a team's draft need represented, and how are GM personas assigned?
- **Chose:** Each team lists 3 positional needs in priority order (`need1` to `need3`). The file stores order only. Code converts order to weights, on a log scale so a lower-listed need isn't near zero. Each team has exactly one persona, assigned from Jose's NFL knowledge, out of three: best-available, needs-driven, trade-happy. The spec's other two (conservative, aggressive) are dropped. Counts: best-available 10, needs-driven 11, trade-happy 11.
- **Amended 2026-10-12:** persona values in `teams.csv` are now BEST_AVAILABLE, NEEDS_DRIVEN and TRADE_HAPPY, matching a Prisma enum, and needs are stored as a `Position` list on Team (D30).
- **Options considered:** Weights stored in the file (not needed, since order is enough for now). The same persona for all 32 teams (rejected, because every team would draft and trade identically). Two persona fields (Jose's Eagles and Saints examples each had two traits; he chose one field). Conservative (rejected: Jose finds it very similar to needs-driven; its teams were reassigned). Aggressive (rejected: Jose was unsure it differs enough from the others; its six teams were reassigned: BUF, IND, KC and LAR to trade-happy, DET to needs-driven, NO to best-available).
- **Why:** Jose: team need is specific to one team while position importance (M) is the same for everyone. He wants the difference between needs to be gentle, not brutal. He didn't want to model contracts or team capital at this stage. On dropping personas, Jose described how often each one trades and how it picks, and "idk if these are different enough to warrant their own persona". Starting labels came from an AI-generated table that Jose checked and edited from his own knowledge; he asked that its descriptions be ignored.
- **Revisit if:** One label per team makes the personas feel too samey, or order alone can't tell a desperate need from a mild one.

### D24. Team and draft-order data: shape and what is left out
- **Date / week:** 2026-10-10, Week 1 (task 3)
- **Question:** What do the team and draft-order data files contain?
- **Chose:** `data/teams.csv` (`id,persona,need1,need2,need3`, 32 rows) and `data/draft-order.csv` (`overall,team,asOf`, 101 rows). Teams are identified by official NFL abbreviations, with no city or nickname column. There is no trade file and no original-owner column. The seed script computes `round` from constant round sizes (32, 32, 37). The order is hand-edited each week and stamped with an as-of date.
- **Amended 2026-10-12:** in the schema, `DraftSlot` uses `overall` as its key, `asOf` is a `DateTime`, and `round` is a stored column. Each mock copies the slots into its own `MockPick` rows (D27).
- **Options considered:** A trade file (rejected: picks already traded in real life are in the past, so only the current picker matters, and in-app trades are database rows). The spec's `originalTeamId` (dropped). Team nicknames (rejected: CLAUDE.md allows city names and abbreviations only). A week number instead of a date (rejected). 96 slots (rejected: the draft has 101 picks, including picks 97 to 101).
- **Why:** Jose: draft order is factual data, there are only about 16 weekly edits, so hand-editing is enough; the working copy of a mock's order is a Task 4 decision.
- **Revisit if:** Hand-editing becomes error-prone (then add an update script), or the UI needs to show where a traded pick came from.

### D23. Data freshness: draft order is live (weekly), prospect board is a snapshot
- **Date / week:** 2026-10-10, Week 1 (task 2)
- **Question:** Do the prospect board and the draft order get kept up to date, and how often?
- **Chose:** The team draft order is live data and gets updated every week; Jose called that "a must". The prospect board (`data/prospects.csv`) is a snapshot: it can be updated every week, but that is not a given.
- **Options considered:** Treating both as snapshots (Claude's suggestion, rejected for the draft order). Treating both as live (rejected for the board: not required). Jose will make the weekly draft-order edits by hand (edit the data file, re-run the seed), with Claude's help; the "update from standings" script that Task 3 asks about is therefore not needed for Week 1. He also floated a maintenance window while he edits the lists (no decision on that). The "as of" date label in the app was a Claude suggestion; Jose has not answered it.
- **Amended 2026-10-27:** Jose will update the prospect board (the college rankings) only at the end of the season, because it changes too much every week. The draft order is still updated by hand, and was refreshed on Oct 26 (week 7).
- **Why:** Jose: draft position can change drastically in a week, especially early in the season like right now. Rankings of individual players move less in a way that matters for the app. Claude's concern, not yet resolved: a mock started before an update must not change underneath the user, so Task 4 has to decide whether a mock copies the pick order when it is created or reads `DraftSlot` live. This also touches the "same seed gives the same draft" rule.
- **Revisit if:** The weekly update turns out to be too much manual work (then the script moves earlier), or ranks start to look stale enough that users notice.

### D22. Prospect ranking: Jose's own judgment, not scraped; column is `boardRank`
- **Date / week:** 2026-10-07, Week 1 (task 2)
- **Question:** Where do the prospect ranks come from, and what is the column called?
- **Chose:** Jose ranks the prospects himself, reading mock drafts and using his own judgment. No scraping and no bulk copying of another site's board. The column `consensusRank` (from SPEC.md and D21) is renamed `boardRank`, because it is no longer a consensus.
- **Options considered:** Scraping Tankathon's big board (data is in its HTML; its robots.txt blocks AI crawlers including ClaudeBot, no terms page found yet, so left unresolved, not approved). Using NFL Mock Draft Database's consensus board (rejected: its terms of service, section 9, ban scraping and bulk download, ban using the content to train, evaluate or augment any LLM without written permission, and point commercial reuse to a paid API). Emailing a site for written permission, and the paid API (budget is about $5 a month): both left open, not pursued. A smaller fixture first and growing it: discussed, count not decided.
- **Why:** Jose: "i can just rank them" and "i'll read mocks and use judgment". He accepted `boardRank` ("that's fine"). The terms-of-service finding was Jose's (he pasted robots.txt and the terms); the reading of section 9 and the options were Claude's. Not stated: how many prospects to start with, or whether physical fields (height, weight, age) are still worth filling in by hand.
- **Revisit if:** A site gives written permission to use its board, or the ranking quality makes the CPU drafts look wrong. Also if a source's terms are found to allow this use.

### D21. Prospect CSV: fields, units and position codes
- **Date / week:** 2026-10-07, Week 1 (task 2)
- **Question:** Which columns go in the prospect CSV, in what format, and which position codes are allowed?
- **Chose:** Required: `id`, `name`, `position`, `school`, `boardRank` (renamed from `consensusRank` in D22). Optional and display-only: `height` (whole inches), `weight` (whole pounds); an empty cell means unknown and becomes NULL at seed time. `tier` is dropped. Allowed positions, uppercase: QB, RB, WR, TE, OT, IOL, DL, EDGE, LB, CB, S. DE is merged into EDGE, OG and C into IOL, and K and P are excluded. Proposed by Claude and accepted without objection: file at `data/prospects.csv`, unique ranks 1 to N, a hand-written short text slug for `id`, dates as `YYYY-MM-DD`. The position list will live in one constant (`lib/positions.ts`) when the schema and seed script need it (Tasks 4 and 5).
- **Amended 2026-10-07:** no age column at all (`dateOfBirth` and then `draftAge` were both dropped). Jose: not all of it is public and he doesn't want empty cells. Header in `prospects.csv` is `id,name,position,school,boardRank,heightIn,weightLb`. School names will be written in full for consistency; `boardRank` will be filled from the final row order once the list is complete.
- **Amended 2026-10-12:** a new `active` column (true or false, all `true` for now), so the header is `id,name,position,school,boardRank,heightIn,weightLb,active` (D28). Height and weight are now required in the schema, not optional (D30). The shared position list is the Prisma `Position` enum in `schema.prisma`, not `lib/positions.ts` (D30).
- **Options considered:** Numeric ids instead of slugs (compared on 2026-10-07; Jose chose slugs with no reason of his own: "i guess we can do names, whatever"). Keeping `tier`. Using the physical fields as scoring inputs. Storing age instead of date of birth. Storing height as `6'2"` text. Merging all linemen into one `OL`. Calling the interior group `OL` (it would read as "all linemen" next to `OT`).
- **Why:** Jose: a tier would be a second ranking and he doubts it adds more than rank itself. The physical fields are for show, because they are hard to turn into one equation across so many ages, heights and weights. NULL for missing values and date of birth for age, no reasons stated. Inches converted to feet and inches for display, so no parsing is needed in the seed script. Positions must be consistent and use the standard abbreviations; he merged OG and C because separating them was "too many technicalities" and OT stays separate because it is its own category (the spec gives it a premium). K and P are out because the mock has only 3 rounds. IOL because plain `OL` is ambiguous (stated as "make it IOL", no further reason).
- **Revisit if:** A feature needs the physical fields in scoring, rank ties appear, a team's need for a center vs. a guard has to be told apart, or a rank edit after a mock starts breaks determinism (open for Tasks 4 and 5).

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
- Which teams the user controls on a mock (needed before task 10), and how that is stored.
- Check Auth.js's current status in its docs.
