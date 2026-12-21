# Phase 01 — Database schema, seed, auth and roles (M1)
Re-read `CLAUDE.md` and `docs/PLAN.md` sections 4, 8 and 16 first. If `docs/SECURITY.md` exists, follow it too and tell me which of its points apply to this phase.

## Part A — Prisma schema and migration
- Add Prisma **6.x (pin the exact version)** to `apps/server`.
- Write `prisma/schema.prisma` with **all** models from PLAN.md §4 now, so later phases don't need disruptive migrations:
  - User, Team, Player, Match, Game, Innings, Ball, Commentary, AiJob, Prediction, ChatMessage, InningsSummary, PushSubscription
- Enums: Role, PlayerRole, GameStatus, InningsStatus, ExtraType (WIDE, NO_BALL, BYE, LEG_BYE), WicketType (BOWLED, CAUGHT, LBW, RUN_OUT, STUMPED), Bucket (B0_5, B6_10, B11_PLUS, mapped to the strings "0-5" / "6-10" / "11+" at the API edge), PredictionStatus, AiJobKind, AiJobStatus, CommentarySource.
- The constraints and indexes from PLAN.md §4 are mandatory. Especially:
  - `@@unique([matchId, seq])` on Ball
  - `@@unique([userId, gameId, innings, over])` on Prediction
  - `@@unique([kind, refId])` on AiJob
- `src/lib/prisma.ts`: a singleton client, disconnected on shutdown.
- Create the first migration (`prisma migrate dev --name init`).

## Part B — Seed (idempotent, safe to run on every deploy)
- `prisma/seed-data.ts`: 4 **fictional** franchise teams (original names, 3-letter codes, a desaturated tint each) with 11 fictional players each.
  - Each player has a role, a batting order and a bowling rating.
  - At least 5 bowlers per team.
  - No real cricketers' names.
- `prisma/seed.ts` upserts:
  - the teams and players
  - `Match { id: "demo", title, status: LIVE, lastSeq: 0 }`
  - the admin user from `ADMIN_EMAIL` / `ADMIN_PASSWORD` env. Skip it with a warning if they are unset; never hard-code them.
- The seed must not reset `lastSeq` or delete data when run again.

## Part C — Auth module (`src/modules/auth/`)
- `schemas.ts` (Zod):
  - email: trimmed + lowercased, max 254
  - password: 8–128 chars
  - name: 1–60, trimmed
- `service.ts`:
  - `hashPassword` / `verifyPassword` with **argon2id** (explain the parameters)
  - `signToken({ sub, role })` with HS256, 24 h, issuer `krikbuzz`
  - `signup`: duplicate email → 409 `EMAIL_TAKEN`; **role is always FAN** (ignore any role in the body)
  - `login`: a generic 401 `INVALID_CREDENTIALS` for both a wrong email and a wrong password, plus a constant-time-ish path (verify against a dummy hash when the user is missing)
- `routes.ts`:
  - `POST /api/auth/signup` → 201 `{ token, user: { id, email, name, role } }`
  - `POST /api/auth/login` → 200, same shape
  - `GET /api/auth/me` → the current user
  - **Never return `passwordHash`.**
- `src/middleware/auth.ts`:
  - `requireAuth` parses the Bearer token, verifies the signature, expiry and issuer, **re-loads the user from the DB**, and attaches `req.user`
  - `requireRole('ADMIN')` → 403 `FORBIDDEN`
  - Missing or invalid token → 401 `UNAUTHORIZED`
- `src/middleware/rateLimit.ts`: an auth limiter per IP (window + max from env, defaults 15 min / 100). Explain why the default is generous: graders' tests create users. Set `app.set('trust proxy', 1)` for Railway and explain it.
- Add a temporary admin-only route `GET /api/admin/ping` to prove the role enforcement. It will be replaced by `/simulate` in Phase 02.

## Part D — Tests (real DB: use a separate `DATABASE_URL` for tests, reset between files)
- signup → 201 + token + user without a password hash; duplicate → 409; invalid body → 400 with the error shape
- signup with `"role":"ADMIN"` in the body still creates a FAN
- login: OK → 200; wrong password → 401; unknown email → 401 (same message)
- `/me` without a token → 401; with a tampered token → 401; with an expired token → 401
- admin ping: fan → 403, admin → 200
- unit tests for hash/verify and token sign/verify

Run the tests and paste the real output.

## Wrap up
- An ER summary (text diagram) and why each unique constraint exists.
- How argon2id and JWT work (simple Hinglish).
- Security notes: user enumeration, brute force, token expiry, why the role is re-checked from the DB.
- 5 walkthrough Q&As.
- Commits:
  1. `feat(db): add prisma schema, init migration and idempotent seed`
  2. `feat(auth): signup/login with argon2id, JWT and server-side roles`

Stop: "✅ Phase 01 complete — ab push kar do".
