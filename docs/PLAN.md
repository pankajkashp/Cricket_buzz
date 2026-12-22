# Krikbuzz Live — Build Plan

Window: **21 Dec 00:00 → 27 Dec 23:59 IST**. Solo.
Score split: 50% live project + 50% AI code walkthrough.

---

## 1. Requirement analysis

| ID | Requirement | What "done" means on the live link | Points area |
|---|---|---|---|
| M1 | Auth + roles | signup/login return `{token,user}`; fan gets 403 on `/simulate`; no token gets 401; nobody can self-assign admin | Auth 10 |
| M2 | Live feed | every delivery stored with seq; scoreboard runs/wkts/overs (legal only)/RR correct to the ball; `/balls?since` exact | Feed 12 |
| M3 | Realtime | 50 clients each get every ball in < 1 s; a reconnect with `since` gets the missed balls in order, then live, with no gaps or duplicates | Realtime 20 |
| M4 | Predictions | one per fan per over (DB unique); locked once the over starts; scored after the over (10/3/0); live leaderboard | Predictions 15 |
| M5 | Chat | realtime per match; 5 msgs / 10 s sliding window → 429; AI moderation → 422; rejected messages never broadcast | Chat 10 |
| M6 | AI | (a) one commentary line per ball, async, from ball data only; (b) Ask answers from stored data, never invents, refuses the unanswerable | AI 18 |
| M7 | Product quality | responsive mobile UI; loading/empty/error states; keyboard + screen-reader basics | Eng/UX 15 |
| G1 | Scale | 2 WS instances, Redis pub/sub, a single active simulator | Bonus-ish |
| G2 | Innings summary | AI summary with exactly 3 grounded highlights at the end of an innings | Bonus-ish |
| B | Bonus | PWA offline scorecard, wicket push notifications, voice Ask | +30 |

Walkthrough topics announced:
1. How a reconnecting fan gets missed balls
2. How we stop the AI from inventing stats
3. What breaks first at 100,000 fans

Section 12 has draft answers.

---

## 2. Final stack
See `CLAUDE.md`. Key reasons, for the walkthrough:
- **Postgres + Prisma.** Ball order (`UNIQUE(matchId, seq)`), one-prediction-per-over (`UNIQUE(userId, gameId, innings, over)`) and "save ball + update score atomically" are all relational guarantees. Postgres gives them natively.
- **Native `ws` over Socket.IO.** The contract is a plain WebSocket URL, and graders will connect with a plain client. Socket.IO needs its own client protocol, so a plain client could not talk to it.
- **Redis.** Used for pub/sub (G1), and the shared sliding-window chat limiter. The simulator needs no leader lock: the database lock decides who bowls (see WALKTHROUGH.md).
- **Single Render service serving API + WS + static web.** One origin means no CORS problems and `wss://same-host/ws` just works.

---

## 3. System architecture

```
                ┌──────────────────────── Render ─────────────────────────┐
 Browser (PWA)  │  Node instance A                 Node instance B (G1)   │
 ─ React app ───┼─▶ Express API  ─┐               Express API             │
 ─ WebSocket ───┼─▶ WS hub        │               WS hub                  │
                │   Simulator*    │                 ▲                     │
                │   AI worker     │                 │                     │
                │        │        ▼                 │                     │
                │        ├──▶ PostgreSQL (balls, users, predictions, chat)│
                │        └──▶ Redis  pub/sub "match:demo"  ──────────────┘│
                │              rate-limit keys                            │
                └─────────────────────────────────────────────────────────┘
 * Every instance runs the simulator loop; a Postgres lock lets only one of them bowl each ball, and that one does the follow-up work.
 External: Groq API (commentary, moderation, ask-intent, summaries)
```

### Per-ball pipeline
1. A simulator tick (every 2500 ms, self-scheduling with drift correction, never overlapping) does:
   - `engine.nextDelivery(state, rng)`
   - this is a **pure function**, unit-tested
2. One DB transaction:
   - `UPDATE match SET lastSeq = lastSeq+1 RETURNING lastSeq`
   - insert the ball
   - update the innings totals and the game state snapshot (JSON incl. RNG state)
   - enqueue an `AiJob(COMMENTARY)`
3. After the commit, publish the ball DTO to Redis `match:demo`. Each instance's WS hub fans it out to its local sockets. The DTO is serialised **once** per instance.
4. If the over completed → score predictions (idempotent) → broadcast a `leaderboard` message.
   If the innings completed → enqueue `AiJob(SUMMARY)`.
5. The AI worker takes the job and calls Groq (timeout 4 s, retries with backoff).
   - On success: validate, then save `Commentary`.
   - On failure: save a factual template line.
   - Either way it broadcasts `{type:"commentary", seq, text}`.

---

## 4. Database schema (Prisma models)

| Model | Key fields | Constraints / indexes |
|---|---|---|
| User | id, email, name, passwordHash, role(FAN/ADMIN), createdAt | `email` unique |
| Team | id, name, shortName, colour | |
| Player | id, teamId, name, role(BAT/BOWL/AR/WK), battingOrder, bowlingRating | index(teamId) |
| Match | id (`"demo"`), title, status, lastSeq, currentGameId | |
| Game | id, matchId, number, teamAId, teamBId, battingFirstId, status, result, state(Json), startedAt, endedAt | unique(matchId, number) |
| Innings | id, gameId, number, battingTeamId, bowlingTeamId, runs, wickets, legalBalls, target, status | unique(gameId, number) |
| Ball | id, matchId, seq, gameId, inningsId, innings, over, ballInOver, isLegal, strikerId, nonStrikerId, bowlerId, batRuns, extraType, extraRuns, totalRuns, isWicket, wicketType, dismissedId, scoreAfter(runs, wkts, legalBalls), flags(overEnd, inningsEnd, gameEnd), createdAt | **unique(matchId, seq)**, index(gameId, innings, over) |
| Commentary | id, ballId, matchId, seq, text, source(AI/FALLBACK), lang | unique(ballId, lang) |
| AiJob | id, kind(COMMENTARY/SUMMARY), refId, status, attempts, runAfter, lastError | index(status, runAfter); unique(kind, refId) → generated once |
| Prediction | id, userId, matchId, gameId, innings, over, bucket, status(PENDING/SCORED/VOID), actualRuns, points | **unique(userId, gameId, innings, over)** |
| ChatMessage | id, matchId, userId, text, createdAt | index(matchId, createdAt) |
| InningsSummary | id, inningsId, summary, highlights(Json[3]) | unique(inningsId) |
| PushSubscription | id, userId, endpoint, p256dh, auth | unique(endpoint) |

Why keep a `Game.state` JSON snapshot: restart recovery. On boot, load the current game's snapshot (including the RNG state). The next ball continues exactly where it stopped. Because the snapshot is written in the same transaction as the ball, it can never disagree with the ball table.

---

## 5. Folder structure

```
krikbuzz-live/
├─ CLAUDE.md
├─ package.json                # npm workspaces
├─ .env.example
├─ docs/                       # PLAN, DESIGN, SECURITY, API, ARCHITECTURE, WALKTHROUGH
├─ apps/
│  ├─ server/
│  │  ├─ prisma/ schema.prisma, migrations/, seed.ts, seed-data.ts
│  │  ├─ src/
│  │  │  ├─ index.ts              # boot: config → db → redis → http+ws → simulator
│  │  │  ├─ app.ts                # express app (exported for supertest)
│  │  │  ├─ config.ts             # zod-validated env
│  │  │  ├─ lib/                  # prisma, redis, logger, errors, http helpers
│  │  │  ├─ middleware/           # auth, requireRole, validate, rateLimit, errorHandler
│  │  │  ├─ modules/
│  │  │  │  ├─ auth/              # routes, service, schemas
│  │  │  │  ├─ matches/           # matches, balls, state, simulate
│  │  │  │  ├─ predictions/       # routes, service, scoring.ts (pure)
│  │  │  │  ├─ chat/              # routes, service, slidingWindow.ts, moderation.ts
│  │  │  │  └─ ask/               # intents.ts, queries.ts, answer.ts, guard.ts
│  │  │  ├─ cricket/              # engine.ts (pure), rng.ts, types.ts, scorecard.ts
│  │  │  ├─ simulator/            # loop.ts, persist.ts
│  │  │  ├─ realtime/             # hub.ts, replay.ts, bus.ts (redis pub/sub)
│  │  │  └─ ai/                   # provider.ts, groq.ts, commentary.ts, summary.ts, worker.ts
│  │  └─ test/ unit/, integration/, load/ws-load.ts
│  └─ web/
│     ├─ public/ manifest, icons, sw
│     └─ src/ app/, routes/, components/, features/{live,scorecard,predict,chat,ask}, lib/, styles/
└─ .github/workflows/ci.yml
```

---

## 6. UI/UX direction
See `docs/DESIGN.md` (written against the 10K checklist).

---

## 7. Data flow
- **First load:**
  - `GET /api/matches/demo/state` gives the full scorecard snapshot plus `lastSeq`.
  - Then the WS opens with `since=lastSeq`.
- **Live:**
  - WS `ball` → the Zustand store applies the ball if `seq === lastSeq + 1`.
  - If there is a gap → refetch `GET /balls?since=lastSeq`.
  - If it is a duplicate → ignore it.
- **WS message types:**
  - `ball`
  - `commentary`
  - `chat`
  - `leaderboard`
  - `prediction_scored` (personal, via user channel)
  - `innings_summary`
  - `game_start`
  - `replay_complete`
  - `ping` / `pong`
- **Mutations** (predict, chat, ask) are REST with TanStack Query. Their results come back to everyone through WS.

---

## 8. Security strategy (baseline — merge with `docs/SECURITY.md` when added)
- **Passwords and tokens:**
  - argon2id hashing
  - JWT HS256 with a ≥ 32-byte secret, 24 h expiry
  - the user is re-loaded from the DB on protected routes, so role changes apply immediately
- **Validation and injection:**
  - Zod on every body, query and param
  - Prisma parameterises every query (no raw SQL built from strings)
- **Headers and limits:**
  - `helmet` with a CSP that allows only self + the WS host
  - JSON body limit 10 kb
  - CORS allow-list from env
- **Rate limits:**
  - auth: per IP, configurable
  - chat: sliding window in Redis
  - ask: per user
- **XSS:** React escapes by default. No `dangerouslySetInnerHTML`. Chat text is stored raw and rendered as text.
- **WebSocket:**
  - check the `Origin`
  - validate `matchId` / `since`
  - max payload 4 kb
  - heartbeat and terminate dead sockets
  - drop slow clients when `bufferedAmount` exceeds 1 MB
  - clients can only send ping, nothing else
- **AI:**
  - user text is passed as data inside delimiters, never as instructions
  - intent output is schema-validated, with an enum of intents
  - the number post-check on answers
  - question length limit
- **Errors:** central handler. No stack traces in production.

---

## 9. WebSocket replay strategy ("subscribe first, then replay")
Problem: a ball can be published while we are reading history from the DB. If we replay first and then subscribe, that ball is lost. If we subscribe first without care, it is sent twice.

On connect with `since = S`:
1. Register the socket in the match room in **buffering mode**. Live balls go into `socket.buffer`.
2. Query `balls WHERE matchId=? AND seq > S ORDER BY seq` (in pages of 500) and send each one. Track `lastSent`.
3. Flush the buffer: send only balls with `seq > lastSent`, in order. Then switch the socket to live mode.
4. Send `{type:"replay_complete", lastSeq}`.

Invariant: the server never sends `seq <= lastSent` to a socket. The client also ignores duplicates and fetches gaps. That gives two layers of defence.

Tests:
- an integration test that publishes balls *during* replay and asserts the result is exactly `[S+1..N]` with no duplicates
- a load script with 50 clients that measures p50/p95/max latency, missing balls and duplicates

---

## 10. AI grounding strategy
**Commentary**
- Prompt input: only the ball DTO (batter name, bowler name, runs, extra, wicket type, score after, over.ball).
- System rules:
  - one sentence, ≤ 20 words
  - no shot direction or fielders unless present (they are never present)
  - no stats beyond the given fields
- Post-validation:
  - length check
  - every number in the output must be in the allowed set (runs, score, wickets, over)
  - player names must be from the ball
- Fails → template line, e.g. "Bumrah to Kohli, FOUR. Score 54/2 after 6.3 overs."
- Cost control:
  - small fast model, max 60 output tokens
  - one generation per ball, shared by everyone
  - the job queue throttles to the provider's RPM; if behind, newest balls go first and old ones get the template

**Ask the match**
1. Guard: length ≤ 300, strip control characters, wrap in `<question>` tags.
2. LLM → JSON `{intent, params}` against a fixed enum, for example:
   - `TOP_SCORER`
   - `PLAYER_RUNS`
   - `PLAYER_SIXES`
   - `PLAYER_FOURS`
   - `TOP_WICKET_TAKER`
   - `CURRENT_SCORE`
   - `RUN_RATE`
   - `REQUIRED_RUNS`
   - `REQUIRED_RATE`
   - `RUNS_IN_LAST_N_OVERS`
   - `HIGHEST_STRIKE_RATE`
   - `BOWLER_ECONOMY`
   - `PARTNERSHIP`
   - `UNSUPPORTED`
3. Zod-validate. Fuzzy-match player names to the DB roster. If there is no match → clarify or refuse.
4. Run the whitelisted query function → `facts` object (+ supporting ball seqs).
5. LLM phrases the answer **from facts only**.
   - Post-check: every number in the answer ∈ facts.
   - Otherwise use the deterministic template answer.
6. `UNSUPPORTED`, or a question about data we don't have (weather, other matches, future) → a polite refusal. Never guess.
7. Response `{answer, facts?, evidence?: [seq...]}`. Extra fields are fine; `answer` is required.

---

## 11. Deployment (free tiers only, tuned for speed)
Budget is zero. Everything below is a free tier, and the speed choices are listed with the reason for each.

### Where each piece runs
| Piece | Host (free) | Region | Why |
|---|---|---|---|
| API + WS hub + simulator + AI worker + built web app | **Render free web service** (native Node, `render.yaml`) | Singapore | persistent Node process with WebSockets; Singapore is the closest free region to India |
| Postgres | **Supabase free** | Singapore (ap-southeast-1) | same region as Render, so each per-ball transaction is a few ms; 500 MB is plenty for a week of balls |
| Redis | **Redis Cloud free** (30 MB, no command cap) | nearest AP region | pub/sub, chat limiter. Optional: without `REDIS_URL` the app uses an in-process bus and limiter |
| Keep-alive | **cron-job.org** hitting `/api/health` every 10 min | — | Render free sleeps after 15 min without inbound traffic; the simulator makes none. One always-on service uses ~720 of the 750 free hours |
| Frontend mirror (optional) | **Vercel** | edge CDN | fast showcase URL; talks to the Render API/WS cross-origin |
| LLM | **Groq free** → **Gemini free** fallback → template | — | no paid tier |

**The graded live link is the Render URL**, because Vercel cannot proxy WebSockets and the graders open `wss://<link>/ws` on the same host as `/api`.

### Speed checklist
- **No cold starts:** keep-alive ping, and the simulator + DB connection are warm. On boot the simulator resumes from the DB snapshot (restart-safe).
- **Static assets:** Vite build with hashed file names served with `Cache-Control: public, max-age=31536000, immutable`; `index.html` is `no-cache`. Pre-compress with brotli + gzip at build time (`vite-plugin-compression`) and serve the `.br` file when accepted, so the tiny Render CPU does no compression work.
- **Bundle:** initial JS ≤ 200 kB gzip; Scorecard charts, Ask voice and admin are lazy routes. Fonts self-hosted via Fontsource, latin subset only, `font-display: swap`, the display font preloaded.
- **First paint:** the inline theme script + critical CSS in `index.html`; the scoreboard skeleton has the final size (no layout shift).
- **Data:** first load is a single `GET /api/matches/demo/state`; after that only WS deltas. The last ~500 balls are kept in memory per instance so reconnect replays rarely touch Postgres.
- **WS fan-out:** serialise each message once; `perMessageDeflate` off (saves CPU on 0.1 vCPU); heartbeat 15 s.
- **DB:** one pooled Prisma client (`connection_limit` 5, Supabase session pooler URL for the app and the migrations); indexes from §4.
- **AI never on the hot path:** commentary is a background job; AI commentary is generated only while ≥ 1 fan is connected, otherwise the factual template line is used (keeps us inside free quotas).
- **Measure, don't guess:** the 50-client load test and Lighthouse mobile run against the live link, real numbers into `docs/QUALITY.md`.

### Build and start
- Build: install, compile, migrate and seed, exactly as in `render.yaml` (web into `apps/web/dist`, served by Express).
- Start: `node apps/server/dist/src/index.js`, listening on `0.0.0.0:$PORT`.
- Health check path: `/api/health`.
- Env vars: `DATABASE_URL`, `REDIS_URL` (optional), `JWT_SECRET`, `GROQ_API_KEY`, `GROQ_MODEL_FAST`, `GROQ_MODEL_SMART`, `GEMINI_API_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS` (includes the Vercel URL), `PUBLIC_URL`, `VAPID_*`, `SIMULATOR_INTERVAL_MS=2500`.
- **Deploy early (Day 2)** and redeploy after every phase.
- G1 (2 instances) does not fit in 750 free hours, so it is proven locally (2 processes + nginx + the multi-instance test) and documented with real numbers.

## 12. Walkthrough answers (draft — refine in Phase 12)
- **Reconnect:**
  - The client keeps `lastSeq` (memory + localStorage) and reconnects with `since=lastSeq` and jittered backoff.
  - The server subscribes first, replays from Postgres in order, and flushes the buffered live balls with `seq > lastSent`.
  - The client also dedupes and gap-fills.
- **AI not inventing stats:**
  - Commentary only sees one ball.
  - Ask never lets the model touch data. The model only classifies the intent.
  - Our code runs fixed queries, and the model phrases verified facts.
  - The number post-check, with a template fallback.
  - Refusals for unsupported intents.
- **100k fans — what breaks first:**
  1. A single Node process's fan-out: CPU and memory for ~100k sockets, plus event-loop lag at each ball.
  2. A reconnect storm after a deploy or a network blip, which hammers Postgres with replay queries.
  3. The DB connection pool.

  Fixes:
  - horizontal WS nodes behind the LB with Redis pub/sub (already G1)
  - serialise once
  - keep the last ~500 balls in a Redis list/stream so replays don't hit Postgres
  - jittered backoff
  - a connection cap per node
  - read replicas
  - a CDN for static files
  - chat sharded per room with sampling/slow-mode

---

## 13. Roadmap (phase → day)

| Day | Date | Phases (prompts/) | Push checkpoint |
|---|---|---|---|
| 1 | Mon 21 | 00 setup, 01 foundation (scaffold, DB, auth) | after each phase |
| 2 | Tue 22 | 02 cricket engine + simulator, 03 realtime WS + replay + load test, **03b first Render deploy** | live link up by night |
| 3 | Wed 23 | 04 predictions + leaderboard, 05 chat + moderation | redeploy |
| 4 | Thu 24 | 06 AI commentary + Ask the match, 07 web foundation + design system | redeploy |
| 5 | Fri 25 | 08 web features (all screens, states, a11y) | redeploy |
| 6 | Sat 26 | 09 G1 scale + G2 summary, 10 bonus (PWA, push, voice) | redeploy |
| 7 | Sun 27 | 11 hardening + tests + CI, 12 docs + walkthrough prep. **Code freeze 6 PM**, final deploy + smoke test | final |

If you fall behind: drop bonus voice → push → G2 → G1, in that order. Never drop M1–M7.

---

## 14. Accounts, software, keys
- Node 20+, Git, Docker Desktop (local Postgres + Redis via `docker compose`), VS Code, Claude Code
- GitHub repo
- Render, Supabase, Redis Cloud, cron-job.org and Vercel accounts (all free); Groq and Gemini free API keys
- Groq API key (console.groq.com). Check your model limits in the console. A paid tier is recommended for the always-on commentary.
- VAPID keys (generate with `npx web-push generate-vapid-keys`) for push

---

## 15. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Free LLM quotas at ~24 balls/min | AI only while fans are connected; Groq → Gemini fallback; template line; never blocks the feed |
| Render free sleeps → simulator stops | cron-job.org keep-alive every 10 min; restart recovery from the DB snapshot |
| Seq gaps/dupes during replay | subscribe-first replay + client dedupe + integration test |
| Two instances both simulating (G1) | A Postgres advisory lock per match, and a turn is skipped when the last ball is young; a ball insert conflict fails safely due to `UNIQUE(matchId, seq)` |
| Restart mid-over | state snapshot in the same transaction as the ball |
| Grader's prediction timing | `GET /state` exposes `predictionWindow {innings, over}`; clear 409 errors |
| UI looks "AI-generic" | DESIGN.md rules, custom fonts and colours, no default shadcn look |
| Running out of time | phase order + cut list above; deploy early |

---

## 16. Decisions on ambiguous requirements
1. **`GET /api/matches` shape** → `{ "matches": [ {id, title, status, teams, score, lastSeq} ] }`, matching the `{balls:[...]}` style.
2. **Over numbering** → 0-based, the same in balls and predictions.
3. **Prediction window**:
   - You can predict any over in the current innings that has not started yet, up to `currentOver + 1`.
   - Innings 2 over 0 can be predicted at any time during innings 1.
   - Innings 1 over 0 of a fresh game is not predictable, because no gap is allowed between balls.
   - "Over started" = its first delivery (legal or not) is stored.
   - Errors: 409 `PREDICTION_LOCKED`, 409 `ALREADY_PREDICTED`, 400 `INVALID_OVER`.
4. **Predictions are scoped to the current game**. The leaderboard sums points for the whole `demo` match (all games) and also returns the current-game rank of the caller if authenticated.
5. **Scoring trigger** → when the ball that completes the over is stored. Overs cut short by the innings ending → VOID.
6. **Chat moderation**:
   - First a fast deterministic filter (English/Hindi/Hinglish list + normalisation of l33t/spacing).
   - Then the LLM classifier with a 2 s timeout.
   - If the LLM fails, the deterministic result decides (fail-open after the filter). Documented trade-off: chat stays usable during a provider outage.
   - 422 body: `{error:{code:"MESSAGE_BLOCKED", message}}`.
7. **Rate limit** → a Redis sorted-set sliding window, 5 per 10 s per user per match. 429 with a `Retry-After` header.
8. **WS auth** → reading is public (the scoreboard is public). The client sends no commands except `ping`. An optional `token` query param links the socket to a user for personal events.
9. **`/simulate` body** → `{action: "step" | "pause" | "resume" | "reset"}`, default `"step"`. `reset` starts a new game; seq keeps increasing.
10. **`/balls` volume** → returns every ball after `since`, sent page by page so memory stays small. A client that wants pages adds `limit` (max 5000) and reads `hasMore` and `nextSince`.
11. **Commentary language** → English for every ball. Hindi is generated on demand later only if time allows (bonus polish, not required).
12. **Teams/players** → fictional names (no real players), 4 teams rotating so demo games feel varied.
13. **Leaderboard ties** → more exact hits first, then whoever reached the score earlier. Only scored predictions count; VOID ones do not.
14. **Old balls** → balls of games that finished more than `BALL_RETENTION_HOURS` (48) ago are deleted, with their commentary and AI jobs, so the free 500 MB database never fills up. Users, predictions, chat, final scores and `lastSeq` are never touched. So `?since=0` starts at the oldest kept ball, not always at seq 1: clients must accept a gap at the start of a replay.
15. **AI commentary with a free quota** → our Groq account allows 100 requests a day per model, and we bowl about 34,560 balls a day.
    So one request covers the balls of 10 seconds (`COMMENTARY_BATCH_MS`), only while a fan is connected, on a model of its own.
    Every other ball gets the factual template line at once. A refused line is not asked again: the next batch is a better use of a request.
16. **Ask is open without login**, limited to 10 questions a minute per user or IP, because the required contract does not mention a token.
