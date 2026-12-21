# Phase 02 — Cricket engine, simulator, balls API (M2)
Re-read `CLAUDE.md` "Domain conventions" and PLAN.md §3, §4 and §16 first.

## Part A — Pure engine (`src/cricket/`) — no DB, no timers, 100% unit-testable
- **`rng.ts`**
  - Seeded PRNG (mulberry32).
  - Its state is a single integer that can be serialised and restored.
- **`types.ts`**
  - `GameState`: teams, toss/batting order, `innings[1|2]`, `rngState`, `freeHit`, `status`, `result`.
  - Per innings:
    - runs, wickets, legalBalls, extras breakdown
    - batters map (runs, balls, 4s, 6s, out, dismissal text)
    - bowlers map (legalBalls, runs, wickets, maidens)
    - striker, nonStriker, bowler, lastOverBowler
    - currentOverStarted, currentOverRuns
    - fallOfWickets, partnership
  - `Delivery` (the result of one ball).
- **`engine.ts`**
  - `createGame(teams, seed)` and `nextDelivery(state) → { state, delivery }`. **Immutable**: return a new state.
  - Outcome model:
    - weighted probabilities that change by phase: powerplay overs 0–5, middle 6–14, death 15–19
    - slightly better for the batter vs weak bowlers
    - outcomes: dot, 1, 2, 3, 4, 6, wicket, wide, no-ball, bye, leg-bye
  - Rules that must be correct:
    - Wide: 1 + any extra runs, illegal, the batter's balls-faced does not change, conceded by the bowler.
    - No-ball: 1 penalty + bat runs to the batter, illegal, the ball counts as faced, the next ball is a **free hit** (only a run-out can dismiss).
    - Bye/leg-bye: legal, the runs go to the team (not the batter, not the bowler).
    - Strike rotates on odd running runs (including byes and leg-byes, and the running runs on wides) and at the end of the over.
    - Wicket types: bowled, caught, lbw, stumped (striker, credited to the bowler); run out (not credited to the bowler). The new batter comes in by batting order.
    - Over = 6 legal balls.
    - Bowler change at each over. No bowler bowls consecutive overs. Max 4 overs each (T20).
    - The innings ends at 10 wickets or 120 legal balls; innings 2 also ends when the target is reached.
    - Target = innings-1 runs + 1.
    - Result: "X won by N runs" / "X won by N wickets" / "Match tied".
- **`scorecard.ts`**: pure helpers.
  - `runRate`, `requiredRunRate`, `oversText(legalBalls)` → "16.2", `strikeRate`, `economy`.
  - `toBallDTO(delivery, seq, ...)` — the exact WS/REST shape:
    ```json
    { "type":"ball", "seq", "matchId", "gameId", "innings", "over", "ballInOver", "isLegal",
      "striker":{id,name}, "nonStriker":{id,name}, "bowler":{id,name},
      "batRuns", "extra":{ "type", "runs" }|null, "totalRuns",
      "wicket":{ "type", "playerOut":{id,name}, "creditedToBowler" }|null, "freeHit",
      "score":{ "runs", "wickets", "overs":"16.2", "legalBalls", "runRate", "target"|null, "required"|null, "rrr"|null },
      "events":{ "overEnd", "inningsEnd", "gameEnd" }, "result"|null, "ts" }
    ```
- **Unit tests** (`test/unit/engine.*.test.ts`) — a deterministic seed, plus hand-built states for edge cases:
  - legal vs illegal counting and over completion only on the 6th legal ball
  - wide/no-ball/bye accounting; free hit
  - strike rotation (odd runs, end of over, odd runs on the last ball of the over)
  - wickets: new batter, credited vs not credited
  - bowler rotation constraints
  - innings end at 10 wkts / 120 balls; chase end on the target; tie; result text
  - **invariants over 200 simulated full games:**
    - total runs = sum of batter runs + extras
    - bowler runs + byes + leg-byes = total
    - legal balls ≤ 120
    - wickets ≤ 10
    - no bowler > 24 legal balls

## Part B — Simulator (`src/simulator/`)
- **`persist.ts`** — `recordDelivery(matchId)` does in **one Prisma `$transaction`**:
  1. Load the current game state (or create a new game if none or the last one is completed. The game number increments; teams rotate among the 4).
  2. `nextDelivery`.
  3. Allocate seq atomically (`UPDATE "Match" SET "lastSeq" = "lastSeq" + 1 ... RETURNING`).
  4. Insert the Ball.
  5. Update Innings and the `Game.state` snapshot (including `rngState`).
  6. Insert `AiJob(COMMENTARY, refId=ballId)`.

  It returns the ball DTO.
- **`loop.ts`**:
  - A self-scheduling `setTimeout` with drift correction (`SIMULATOR_INTERVAL_MS`, default 2500). Ticks never overlap (a mutex).
  - If a tick fails: log it and continue on the next tick (never crash the process).
  - `pause()`, `resume()`, `step()`, `reset()`.
  - Emits a `ball` event (EventEmitter) after the commit. Phase 03 will publish it.
- **Restart recovery:** on boot, the loop resumes from the stored snapshot. Write a test: run N balls, "restart" (new loop instance), run more, and assert that seq continues and the state is identical to an uninterrupted run with the same seed.
- **Toggles:** start automatically when `SIMULATOR_ENABLED=true` (default true; false in tests).

## Part C — Routes (`src/modules/matches/`)
- `GET /api/matches` → `{ matches: [{ id, title, status, lastSeq, teams, score }] }`.
- `GET /api/matches/:id` → the match + the current game summary. Unknown id → 404.
- `GET /api/matches/:id/state` → the full scorecard snapshot for the UI:
  - batting/bowling cards for both innings, FOW, current over pips, `lastSeq`
  - `predictionWindow: { innings, over } | null` — the rules are in PLAN.md §16.3, so put the function in `cricket/predictionWindow.ts` (pure)
- `GET /api/matches/:id/balls?since=<int ≥ 0>&limit=<1..5000, default 1000>` → `{ balls: [...DTO], hasMore, nextSince }` — ascending, `seq > since`. Bad params → 400.
- `POST /api/matches/:id/simulate` (`requireAuth` + `requireRole('ADMIN')`):
  - body `{ action?: "step"|"pause"|"resume"|"reset" }`, default `"step"`
  - returns `{ ok: true, action, lastSeq, status }`
  - Remove the temporary admin ping from Phase 01.

## Part D — Tests
- Integration:
  - `/balls?since` correctness and ordering
  - limit and `hasMore`
  - 400 on bad `since`
  - `/simulate`: 401 / 403 / 200 and that `step` creates exactly one ball with `seq = previous + 1`
- Timing test: with a 50 ms interval, 40 ticks produce strictly increasing contiguous seqs and no overlap.

Paste the real test output, then run the server for ~30 s and paste `GET /balls?since=0` (trimmed) plus `GET /state`.

## Wrap up
- Explain:
  - the engine rules (simple Hinglish)
  - why the engine is pure
  - why seq is allocated inside the transaction
  - how restart recovery works
  - why the timer is self-scheduling (not `setInterval`)
- Security: `/simulate` is admin-only, and all params are validated.
- 5 walkthrough Q&As (e.g. "what happens if the server crashes mid-transaction?").
- Commits:
  1. `feat(cricket): pure T20 engine with seeded RNG and scoring rules`
  2. `feat(simulator): transactional always-live demo simulator with restart recovery`
  3. `feat(api): matches, balls since, state and admin simulate endpoints`

Stop: "✅ Phase 02 complete — ab push kar do".
