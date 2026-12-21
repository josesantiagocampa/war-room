# War Room

An NFL mock draft simulator where AI general managers negotiate trades within a deterministic value model and grade every draft.

**Try it: [war-room-coral-nu.vercel.app](https://war-room-coral-nu.vercel.app)**. No sign-in needed.

## What you can do

- Take over one or more teams for a draft of 1 to 3 rounds, and choose how predictable the CPU is.
- Draft against CPU teams that weigh the prospect rankings, their needs and their GM's persona.
- Propose pick trades. The other GM accepts or declines and answers in character.
- Field trade-up offers from CPU teams while you are on the clock.
- See a grade for every team when the draft ends.

## How it works

- **Code decides, the model talks.** Trade values, verdicts, offers and grades are plain TypeScript. The model only writes the GMs' messages, so it cannot change a pick or a value.
- **The model is allowed to fail.** Every call has a 5 second timeout, schema validation and a fixed fallback message, with caps per mock and per day.
- **The server owns the draft.** Every pick is a database row, and picks are written in a transaction. A stale request, such as a double click, gets 409 Conflict.
- **Drafts are reproducible.** All CPU randomness comes from a seed stored with the mock, so the same seed and choices give the same draft.

The draft, trade and grading logic lives in [`lib/draft/`](lib/draft/), [`lib/trades/`](lib/trades/) and [`lib/grades/`](lib/grades/), apart from the database and the UI, and is unit tested.

## Stack

TypeScript (strict), Next.js App Router, React, Tailwind CSS and shadcn/ui, PostgreSQL on Neon with Prisma, Zod, the Anthropic API, Vitest, GitHub Actions and Vercel.

## Run it locally

You need Node 24 and a PostgreSQL database (the project uses [Neon](https://neon.tech)).

```bash
npm ci
cp .env.example .env.local   # then fill in the database URLs
npx prisma migrate deploy    # create the tables
npx prisma db seed           # load teams, prospects and the draft order
npm run dev                  # http://localhost:3000
```

`ANTHROPIC_API_KEY` is optional. Without it, the GMs use fixed messages.

Checks: `npm run lint`, `npm run typecheck` and `npm test`. Tests need no database or API key.

## More

- [Spec](docs/SPEC.md): features, data model and API, including what is still planned
- [Decisions](docs/DECISIONS.md): the main design choices, their alternatives and the reasons

This is an independent project, not affiliated with or endorsed by the NFL.
