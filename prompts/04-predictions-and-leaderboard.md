# Phase 04 — Predictions and live leaderboard (M4 — 15 points)
Re-read the CLAUDE.md domain conventions and PLAN.md §16 (items 3–5).

## Part A — Rules as pure functions (`src/modules/predictions/scoring.ts` + `cricket/predictionWindow.ts`, which already exists from Phase 02; extend it)
- `bucketOf(runs)`: 0–5 → "0-5", 6–10 → "6-10", ≥ 11 → "11+".
- `pointsFor(predicted, actual)`: exact 10, adjacent (index diff 1) 3, otherwise 0.
- `isPredictable(state, innings, over)` follows PLAN.md §16.3 exactly. It returns a reason code when the over is not predictable:
  - `PREDICTION_LOCKED` — already started or finished
  - `INVALID_OVER` — out of range or too far ahead
  - `GAME_NOT_LIVE`
- Unit-test every branch, including:
  - a wide as the first delivery starting the over
  - innings 2 over 0 during innings 1
  - an innings ending early → void

## Part B — Endpoint `POST /api/matches/:id/predictions` (requireAuth, fans and admins)
- **Body (Zod):** `{ innings: 1|2, over: int 0..19, bucket: "0-5"|"6-10"|"11+" }`
- **The check and the insert run in one transaction**, which removes the race between checking the window and inserting:
  1. Lock the current game row (`SELECT ... FOR UPDATE` via `$queryRaw` with parameters, or a serializable transaction; explain the choice).
  2. Check `isPredictable` against the **locked** state.
  3. Insert. On a unique violation (P2002) → 409 `ALREADY_PREDICTED`.
- **Responses:**
  - 201 `{ prediction: { id, innings, over, bucket, status: "PENDING" } }`
  - 409 `PREDICTION_LOCKED` / `ALREADY_PREDICTED`
  - 400 `INVALID_OVER`
  - 404 for an unknown match
- **Also:**
  - `GET /api/matches/:id/predictions/me` → my history for the current game, with points and the actual runs
  - `GET /api/matches/:id/predictions/window` → `{ innings, over, locksAt: "over.1" } | null`

## Part C — Scoring after the over (idempotent)
- In the simulator's post-commit hook, when `events.overEnd`:
  - compute the over's total runs (sum of `totalRuns` for that game/innings/over, extras included) **from the DB**
  - then, in one statement per bucket: `UPDATE Prediction SET status='SCORED', actualRuns=?, points=? WHERE gameId=? AND innings=? AND over=? AND status='PENDING'`
  - `WHERE status='PENDING'` makes it impossible to award points twice, even if the hook runs again. Explain this.
- When `events.inningsEnd`: set any PENDING predictions for overs of that innings that never started to `VOID` (0 pts).
- After scoring:
  - publish `{type:"leaderboard", top: [...10], updatedAt}` to the match room
  - publish `{type:"prediction_scored", innings, over, bucket, actualRuns, points}` to each affected user's channel

## Part D — Leaderboard
- `GET /api/matches/:id/leaderboard` → `{ leaderboard: [{ rank, userId, name, points, predictions, exact, accuracy }], me?: {...} }`
  - The whole `demo` match. Ties are broken by more exact hits, then earliest reach (or dense rank, but document it).
  - `me` is included when a Bearer token is sent, even if outside the top 10.
- Use a single SQL aggregate (Prisma `groupBy` or parameterised `$queryRaw`). Add an index if needed. Explain the complexity.
- Optionally cache it in Redis for 2 s, invalidated on scoring.

## Part E — Tests
- Integration:
  - predict the next over → 201
  - same over again → 409 `ALREADY_PREDICTED`
  - an over already started → 409 `PREDICTION_LOCKED`
  - over 25 → 400
  - no token → 401
- **Concurrency:** 10 parallel identical requests from one user → exactly 1×201 and 9×409, and 1 row in the DB.
- **Scoring:** drive the simulator with `step()` through an over and assert the points for exact/adjacent/miss. Run the scoring hook twice → the points don't change.
- Void on an early innings end (a hand-built state or a seeded game where it happens).
- The leaderboard order and the `me` field.

Paste the real outputs. Redeploy, then predict on the live link with curl and paste the results.

## Wrap up
- Explain:
  - the race conditions (double submit; predicting at the exact moment the over starts) and how the transaction, the row lock and the unique constraint solve them
  - idempotent scoring
- 5 walkthrough Q&As.
- Commits:
  1. `feat(predictions): over predictions with locking, idempotent scoring and live leaderboard`
  2. `test(predictions): concurrency, locking and scoring tests`

Stop: "✅ Phase 04 complete — ab push kar do".
