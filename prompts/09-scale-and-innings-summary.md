# Phase 09 — G1 horizontal scale + G2 AI innings summary

## Part A — G1: 2 WS instances with Redis pub/sub
- **The leader lock (`src/simulator/leader.ts`):**
  - Redis `SET leader:demo <instanceId> NX PX 10000`, renewed every 3 s with a Lua compare-and-extend.
  - Only the leader runs the simulator loop and the AI worker. On losing the lock → stop them.
  - On a leader crash, another instance takes over within ~10 s. The engine state recovers from the DB snapshot.
  - Explain the brief possible gap (≤ 10 s with no balls) vs the 3 s rule, and mitigate it with a shorter TTL (e.g. 4 s with 1 s renewal). Measure and document the real failover time.
- **Safety net:** even with split-brain, `UNIQUE(matchId, seq)` + the `lastSeq` row lock means two leaders cannot create the same seq; the loser's transaction fails and it steps down.
- **Every instance runs:** the HTTP API, the WS hub subscribed to Redis `match:*` and `user:*`, and the shared chat limiter (already Redis).
- **Recovering from missed Redis messages:**
  - Redis pub/sub is fire-and-forget.
  - Each instance tracks `lastSeqSeen` per match. If a ball arrives with a seq gap, the instance fetches the missing balls from Postgres and broadcasts them in order before the new one.
  - A 5 s watchdog compares `lastSeqSeen` with the DB's `lastSeq`.
- **Local demo:**
  - `docker-compose.scale.yml` with 2 server containers on ports 4001/4002 + an nginx round-robin on 8080 (WS upgrade headers set)
  - `npm run scale:demo`
- **The test:** `test/integration/multi-instance.test.ts`.
  - Start 2 app instances in-process (different ports, the same DB and Redis); only one becomes leader.
  - Connect 25 clients to each; produce 30 balls.
  - All 50 clients receive all 30 in order.
  - Kill the leader → the other takes over → seq continues without duplicates.
- **On Railway:** set replicas = 2 (if your plan supports it) and rerun the 50-client load test. Record the real numbers in `docs/QUALITY.md` (note which instance each client hit, using an `instanceId` field in `replay_complete`).

## Part B — G2: AI innings summary with exactly 3 highlights
- **Trigger:** on `events.inningsEnd`, enqueue `AiJob(SUMMARY, refId=inningsId)` (unique, so it runs once).
- **Facts builder (pure, tested):**
  - the total, overs, run rate
  - the top 2 batters (runs, balls, 4s, 6s)
  - the top 2 bowlers (figures)
  - the highest partnership, the most expensive over, the best over, the fall of wickets
  - each with evidence seqs
- **The candidate highlight list** is computed by code (e.g. "Highest score: Mehta 64 (38)"). The LLM picks **exactly 3** by id and writes a ≤ 60-word summary using only the facts.
  - Output JSON `{summary, highlightIds:[a,b,c]}`, Zod-validated (exactly 3 unique valid ids), with the number post-check on the summary.
  - Fallback: the template summary + the top 3 by a fixed priority.
- Store `InningsSummary`, publish `{type:"innings_summary", innings, summary, highlights:[{text, evidenceSeqs}]}`.
- `GET /api/matches/:id/summaries?gameId=` for the UI.
- **The UI:** a summary card at the innings break in the Live feed and in the Scorecard tab. Highlights are tappable to scroll to the evidence balls.
- **Tests:** the facts builder on a seeded innings; the validator rejects 2 or 4 highlights and unknown ids; the fallback path.

## Wrap up
- Explain:
  - the leader election
  - why pub/sub alone isn't reliable, and our gap recovery
  - the failover numbers
  - how G2 stays grounded
- The 100k-fans answer updated with what you measured.
- Commits:
  1. `feat(scale): redis leader lock, multi-instance fan-out and gap recovery`
  2. `feat(ai): grounded innings summary with exactly three verified highlights`

Stop: "✅ Phase 09 complete — ab push kar do".
