# Phase 00 — Kickoff and scaffold
Paste everything below into Claude Code from the repo root.

---

Read `CLAUDE.md`, `docs/PROBLEM_STATEMENT.md`, `docs/PLAN.md` and `docs/DESIGN.md` fully before doing anything.

## Step 1 — Show me you understood (no code yet)
Reply with:
1. A 10-line summary of what we are building and how it is scored.
2. The required API contract, as a checklist.
3. Anything in the docs you think is wrong, risky or contradictory, with your recommendation.

Wait for my "ok" before Step 2.

## Step 2 — Scaffold the monorepo
Build exactly this (nothing from later phases):
- Root `package.json` with npm workspaces `apps/*`. Scripts: `dev`, `build`, `test`, `typecheck`, `lint`.
- `apps/server` set up as in the CLAUDE.md stack:
  - TypeScript ~5.9, CommonJS, strict + `noUncheckedIndexedAccess`
  - `tsx` for dev, `tsc` for build
  - Vitest + Supertest
- `src/config.ts`: Zod-validated env. The app must refuse to boot with a clear message when something is missing or invalid.
  - Vars now: `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` (min 32 chars), `CORS_ORIGINS`, `LOG_LEVEL`.
  - Later vars may be optional with defaults.
- `src/lib/logger.ts` (pino; pretty only in dev).
- `src/lib/errors.ts`: an `AppError(status, code, message)` class plus helpers (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooMany`).
- `src/middleware/errorHandler.ts`:
  - converts Zod errors → 400, `AppError` → its status, unknown → 500
  - shape `{ error: { code, message, details? } }`
  - no stack traces in production
- `src/app.ts` exports `createApp()`:
  - `helmet`, `cors` (allow-list from env), `express.json({ limit: '10kb' })`
  - request logging, `GET /api/health` → `{ status: "ok" }`, a 404 handler, the error handler
- `src/index.ts`: create the http server from the app, listen, and shut down gracefully on SIGTERM/SIGINT.
- `docker-compose.yml` for local Postgres 16 + Redis 7 with healthchecks.
- `.env.example` with every variable and a comment each (no real secrets). Add `.gitignore` and `.editorconfig`.
- `test/integration/health.test.ts`: health returns 200 + exact body; an unknown route returns 404 with the error shape.
- A minimal `README.md` stub: name, one-line description, "Getting started" (docker compose up, copy env, npm i, npm run dev).

## Step 3 — Verify
Run `npm run typecheck` and `npm test` and paste the real output. Start the server and `curl /api/health`, then paste the result.

## Step 4 — Wrap up (as CLAUDE.md "How to work with me")
- Explain each file in 1–2 lines.
- Explain why `createApp()` is separate from `index.ts` (testability).
- Security notes: helmet, body limit, env validation.
- 3–5 walkthrough Q&As.
- Commit message: `chore: scaffold monorepo with typed config, health check and error handling`

Then stop with "✅ Phase 00 complete — ab push kar do".
