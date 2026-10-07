# Weekend 0 cheat sheet

The nine quiz questions with the correct answers. Re-read before Friday's "quiz me".

## Q1. You `git push` to `master`. What happens automatically, which part is CI and which is CD, and what if something is broken?

- **CI (GitHub Actions)** checks the code: install, lint, build. **CD (Vercel)** builds and publishes it.
- Both start on the push, **at the same time, independently**. A red CI run does not stop Vercel.
- Vercel runs only `next build`. If that fails, the previous version stays live. A lint error turns CI red but still deploys.
- A build that passes can still fail for users at request time. Neither CI nor Vercel catches that.
- Both run on servers that aren't yours. "Server-side" and "client-side" describe where a request's code runs, not CI vs. CD.

## Q2. Where does the database connection string live on your laptop, on Vercel and in the GitHub Actions workflow? Where must it never go?

- **Laptop:** `.env.local` (gitignored). **Vercel:** environment variables in the dashboard.
- **Workflow:** nowhere, because CI doesn't need it. GitHub Actions does have a safe "secrets" feature, so the YAML would hold a reference to a secret, never the real value.
- **Never:** in git (code, YAML, a committed `.env`), because it stays in history after you delete it. Also never in browser code: variables starting with `NEXT_PUBLIC_` are sent to every visitor.
- `.env.example` holds placeholder names only.

## Q3. Which URL does the running app use and which does the Prisma CLI use? What does "pooled" mean, and where is each choice made?

| | Pooled `DATABASE_URL` | Unpooled `DATABASE_URL_UNPOOLED` |
|---|---|---|
| Used by | the running app | the Prisma CLI (migrations) |
| Chosen in | `lib/db.ts` line 15 | `prisma.config.ts` line 14 |
| Why | a pooler lets many serverless instances share a few real Postgres connections | migrations need a direct, dedicated connection |

Neither is "more private". Both are secrets to the same database.

## Q4. Why is the `PrismaClient` stored on `globalThis` only when `NODE_ENV` isn't `"production"`?

- `next dev` reloads modules on every save. Without `globalThis`, each reload runs `new PrismaClient()` again, and each new client opens its own connections while the old ones stay open. Postgres eventually hits its connection limit and refuses.
- `globalThis` survives reloads, so the one client is reused.
- Production has no hot reload: the module loads once per server instance, so one client is created naturally. It's not about protecting production data; the client reads and writes in both modes.

## Q5. Why can't the draft state be a variable in memory in a route handler on Vercel?

- Vercel runs route handlers as serverless function instances. It starts them as needed and may shut them down when quiet, and the variable disappears with its instance.
- Two instances can run at once, and each has its own memory, so request 2 may land on an instance that never saw request 1.
- The database is one durable place outside any instance, so every instance sees the same rows.
- **Separate reason:** two requests changing the same data at the same time is a concurrency problem. A transaction plus the pick-number check handles it (the 409 in Task 11).

## Q6. Why did `prisma generate` and `npm run build` pass with no `.env.local`? What would make a build need the database?

- `prisma generate` reads `prisma/schema.prisma` and writes code to `generated/prisma`. It never connects to the database.
- `next build` prerenders `○` (static) pages. Code in `ƒ` (dynamic) routes, like `/api/health`, runs only when a request arrives, so its query never ran during the build.
- A build needs a database URL only if a **prerendered page's code queries the database**. Whether tables exist doesn't matter. Watch for this in Task 6.

## Q7. What does `npm ci` do differently from `npm install`, and why does CI need `postinstall`?

- `npm ci` means **clean install**, not continuous integration. It deletes `node_modules` and installs exactly what `package-lock.json` says. It fails if the lockfile and `package.json` disagree, and it never rewrites the lockfile. `npm install` can quietly pick newer versions.
- `postinstall` runs `prisma generate`. `generated/prisma` is gitignored, so a fresh machine doesn't have it. Without it, `lib/db.ts` can't import the client and the build fails.

## Q8. In `app/api/health/route.ts`, why `503` and not `500`? Why not put the real error in the response? Why log it?

- `503` means "temporarily unavailable, a dependency is down." `500` is the generic "something went wrong on the server." The difference is what it tells callers and monitors: an unreachable database isn't a bug in our code (D18).
- Raw database errors can include hostnames, connection details or query text, which helps an attacker. So the response says only `{ ok: false }`.
- The response goes to the caller and the log goes to you. Without the server log you can't learn why it failed. It's your only diagnostic until Sentry is added.

## Q9. Server component vs. client component in the Next.js App Router

- Every component is a **server component** unless its file starts with `"use client"`. So `app/page.tsx` is a server component.
- A **server component** runs on the server. It can `await` a Prisma query and sends finished HTML. It ships no JavaScript to the browser, so it can't use `useState` or click handlers.
- A **client component** runs in the browser. It can use `useState`, effects and click handlers. It can't talk to Postgres and must never hold secrets.
- The marker is `"use client"`, not `useState`.
- Plan: Task 6's prospects page is a server component that queries Prisma. Task 12's draft board is a client component.
- Check this Next.js version's docs in `node_modules/next/dist/docs/` before building (AGENTS.md).
