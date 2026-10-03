# My workflow cheat sheet

## First session only
1. `/output-style learning`
2. Switch the permission mode to **Plan** (mode indicator under the prompt box)
3. Send:
   ```
   Read CLAUDE.md and docs/SPEC.md. Don't write any code yet.
   1. Summarize the project back to me in 5 bullets so I know you understood it.
   2. List anything in the spec that's ambiguous or that you'd push back on.
   3. Break Week 1 into 8–12 small tasks, each doable in one sitting, in build order.
   ```
4. Save the task list to `docs/TASKS.md`

## Every task
1. **Propose first:**
   ```
   Next task: <task>.
   Here's how I'd do it: <3–5 bullets>.
   Critique my approach before implementing anything.
   ```
2. Approve or argue with the plan, then let it build. Fill in the `TODO(human)` spots.
3. **Read every diff.** Don't understand a line? Ask "why this and not X?"
4. Run it myself: `npm run dev`, `npm test`
5. Commit with my own message. Real decision? One line in `docs/DECISIONS.md`.
6. `/clear` before the next task

## Core logic (`lib/draft/`, `lib/trades/`)
I write it. Claude reviews it and suggests tests.

## Useful phrases
- "Explain this file like I know Python but not TypeScript."
- "What would break if I removed this line?"
- "Write the tests first, then I'll implement the function."
- "Quiz me on this week's code." (Fridays)

## Don't
- "Build the whole draft board"
- Accept changes to more than 3–4 files I haven't read
- Long sessions that drift across features
- Let building replace job outreach: 2–3 messages a day, every day
