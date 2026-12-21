# CLAUDE.md — Krikbuzz Live

Claude Code reads this file in every session. Keep it in the repo root.

## What we are building
Krikbuzz Live is a real-time cricket match centre for a solo, 5-day competition
(21–27 Dec, IST). It is a mobile-first web app with:
- a live scoreboard and a ball-by-ball feed
- over predictions with a leaderboard
- fan chat with AI moderation
- AI commentary for every ball
- "Ask the match", a grounded Q&A over our own stored data

The always-live demo match has id `demo`. Our own simulator drives it.

Scoring: 50% from the live link (automated tests), 50% from a 20-minute AI walkthrough of the code.
**The developer must understand every line, so explain as you build.**

Source of truth, in this order:
1. `docs/PROBLEM_STATEMENT.md`
2. `docs/PLAN.md`
3. `docs/DESIGN.md`
4. `docs/SECURITY.md` (when present)
5. this file

## Stack (decided — do not change without asking)
- Monorepo with npm workspaces: `apps/server`, `apps/web`
- Server: Node 20+, TypeScript (~5.9, CommonJS), Express 5, `ws`, Prisma **6.x** (pinned), PostgreSQL, Redis (`ioredis`), Zod, `argon2` (argon2id), `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `pino`
- AI: Groq through a small provider interface (`src/ai/provider.ts`) so a second provider can be added later. Never call the SDK directly from routes.
- Web: React + Vite + TypeScript, Tailwind CSS, Radix primitives (shadcn only as unstyled primitives, restyled to DESIGN.md), Zustand, TanStack Query, Motion, Recharts, Lucide
- Tests: Vitest + Supertest (server), Playwright (a few e2e), plus a standalone WebSocket load script
- Deploy (**everything must stay on free tiers**, see PLAN.md §11): Render free web service in Singapore runs Express + WS + simulator and also serves the built web app (same origin, this is the graded live link). Supabase free Postgres (Singapore), Redis Cloud free (optional; the app runs single-instance without Redis). Optional Vercel mirror of the frontend. Free LLMs only: Groq free tier with Gemini free tier as fallback.

## Required contract (graders' tests call these — never change shapes)
- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup {email,password,name}` and `POST /api/auth/login {email,password}` → `{ "token", "user": { id, email, name, role } }`. Auth is a Bearer token.
- `GET /api/matches` → `{ "matches": [...] }`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`, every ball with `seq > since`, ascending
- WS `/ws?matchId=<id>&since=<seq>`. Each ball is a JSON message with `"type": "ball"` and an increasing integer `"seq"`.
- `POST /api/matches/:id/predictions {innings, over, bucket}`, where bucket is one of `"0-5" | "6-10" | "11+"`
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat {text}`. Abuse → **422**, rate limited → **429**.
- `POST /api/matches/:id/ask {question}` → `{ "answer": "..." }`
- `POST /api/matches/:id/simulate` — admin only (fan → 403, no token → 401)

Extra endpoints are fine (e.g. `GET /api/matches/:id/state`) as long as the above stay exact.

## Domain conventions (keep consistent everywhere)
- `seq` is per match, starts at 1, and keeps increasing across game loops. Each loop is a `Game` row. It is allocated inside the same DB transaction that inserts the ball.
- `innings` is 1 or 2. `over` is **0-based** (ball "3.2" = over 3, 2nd legal ball). The same indexing is used for predictions.
- Overs count legal balls only. Wides and no-balls are not legal. Byes and leg-byes are legal.
- Over runs for predictions = total runs off every delivery in that over, extras included.
- Run rate = runs ÷ (legal balls ÷ 6), shown to 2 decimals.
- Buckets are ordered `0-5 < 6-10 < 11+`. Exact bucket = 10 pts, adjacent = 3 pts, otherwise 0. An over that never happens (innings ended) → prediction `VOID`, 0 pts.

## Non-negotiable engineering rules
1. **Never block the live feed.** Order of work per ball: persist → broadcast → (async) AI commentary.
2. **The AI never invents numbers.**
   - Commentary gets only the ball's own fields.
   - Ask-the-match uses LLM intent classification, then whitelisted query functions, then an answer written from verified facts. A post-check rejects any number not in the facts.
   - The LLM never writes SQL.
3. Signup always creates `FAN`. `ADMIN` comes only from the seed, using env vars. Re-check the role on the server for every protected route.
4. Validate every input with Zod. Use one central error handler. The error shape is `{ "error": { "code", "message" } }`.
5. No secrets in code or in the frontend bundle. Every config value comes from env and is validated at boot. `.env.example` is kept up to date.
6. Do not mock required functionality in the product. Mocks are allowed **only inside tests**.
7. **Never fabricate test results.** Run the tests and paste the real output. If something fails, say so.
8. Keep files small and modules focused. Prefer clear code over clever code — it must be explainable in a walkthrough.

## How to work with me (the developer)
For every phase:
1. Briefly explain what, why and how (simple Hinglish is welcome for concepts; code, names and docs stay in English).
2. Show the plan of files before writing them.
3. Implement in small steps and run the tests.
4. At the end, give:
   - a short explanation of the key files and functions
   - security notes
   - 3–5 likely walkthrough questions with answers
   - the exact commit message(s)
5. Stop and say **"✅ Phase N complete — ab push kar do"** with the commit message. Do not start the next phase until I paste the next prompt.

If a requirement is ambiguous, check `docs/PLAN.md` → "Decisions on ambiguous requirements". If it is still unclear, ask me instead of guessing.

## Coding discipline (Karpathy guidelines)
The full text is in the `karpathy-guidelines` skill (`.claude/skills/karpathy-guidelines`). In short:
1. **Think before coding.** State assumptions; if a requirement can be read two ways, say so instead of picking silently.
2. **Simplicity first.** The minimum code that meets the requirement and the tests. No speculative abstractions or config. Every line must be explainable in the walkthrough.
3. **Surgical changes.** Touch only what the current phase needs; don't reformat or refactor unrelated code.
4. **Goal-driven.** Turn each requirement into a test or a measurable check, then make it pass. Report the real output.
