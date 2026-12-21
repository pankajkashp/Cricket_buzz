# Phase 03 — Realtime WebSocket hub, replay, load test (M3 — 20 points)
Re-read PLAN.md §3, §7 and §9. This is the highest-value phase. Correctness over cleverness.

## Part A — Event bus (`src/realtime/bus.ts`)
- An interface `Bus { publish(channel, msg), subscribe(channel, handler) }`.
- A Redis implementation (`ioredis`, separate pub and sub connections). Channels: `match:<id>`, `user:<id>`.
- The simulator's `ball` event → `bus.publish('match:demo', dto)`. The WS hub subscribes. This is used even with one instance, so G1 later is only "run 2 instances + a leader lock".
- If Redis is down: log it, and fall back to local in-process delivery so the single instance keeps working. Explain this choice.

## Part B — WS hub (`src/realtime/hub.ts`)
- **Server setup:**
  - `ws` `WebSocketServer({ noServer: true, maxPayload: 4096 })`
  - handle `upgrade` on the same HTTP server for the path `/ws` only
- **Upgrade validation:**
  - `matchId` must exist
  - `since` is an integer ≥ 0 (default: the current `lastSeq`, meaning live only)
  - an optional `token` (verify the JWT and attach `userId` for personal events)
  - an Origin check against the allow-list (allow a missing Origin for non-browser clients like graders' scripts; explain why)
  - on a bad request, reject with an HTTP 400 on the upgrade
- **Rooms:** `Map<matchId, Set<Client>>`. A Client has `{ ws, mode: 'replaying'|'live', buffer: BallDTO[], lastSent, userId? }`.
- **Replay, "subscribe first, then replay"**, exactly as PLAN.md §9:
  1. Add to the room in `replaying` mode. Live balls get pushed to `buffer`.
  2. Page through `balls where seq > since order by seq` (500 per page) and send each one, updating `lastSent`.
  3. Flush the buffer, filtering `seq > lastSent`, sorted.
  4. Switch to `live` and send `{ type:"replay_complete", lastSeq: lastSent }`.
- **Live broadcast:**
  - Serialise the DTO **once** per message, then loop the sockets.
  - Skip any socket where `seq <= lastSent` (duplicate guard), and update `lastSent`.
- **Other message types** go through the same room fan-out (no seq filtering): `commentary`, `chat`, `leaderboard`, `game_start`, `innings_summary`, and per user `prediction_scored`.
- **Heartbeat:** a server ping every 15 s; terminate if no pong by the next ping. Client messages: only `{type:"ping"}` → `{type:"pong"}`. Ignore anything else (and close on spam > 20 msgs/s).
- **Backpressure:** if `ws.bufferedAmount > 1 MB`, terminate that client (it reconnects and replays). Log a counter.
- **Metrics:** `GET /api/health` stays exactly `{ status: "ok" }`. Add `GET /api/metrics` (admin only) with connections per match, messages sent, slow-client drops and the last broadcast duration.

## Part C — Tests
- Integration (a real server on a random port, real WS clients):
  1. Connect with `since=0` after 20 balls → receive seq 1..20 in order, then `replay_complete`, then live 21.. .
  2. **Race test:** start a replay of 300 balls while forcing new balls to publish mid-replay (use `step()` or publish through the bus). Assert the received seqs are exactly contiguous `[since+1 .. N]` with **no duplicates and no gaps**.
  3. Disconnect at seq K, produce 5 balls, reconnect with `since=K` → get K+1..K+5 then live.
  4. Bad matchId / bad since → the upgrade is rejected.
  5. A client sending garbage is ignored; ping → pong.
- **Load script** `test/load/ws-load.ts` (run with `tsx`):
  - Args: `--url wss://host/ws --match demo --clients 50 --duration 60`.
  - Each client records receive time vs the ball's `ts` (server timestamp) **and** the time since the first client received that seq.
  - Report: balls seen, per-client missing/duplicate counts, latency p50/p95/max, and the % of deliveries under 1000 ms. Exit code ≠ 0 if any client missed or duplicated a ball or p100 ≥ 1000 ms.
  - Also a `--reconnect` mode: each client randomly drops once and reconnects with `since=lastSeq`; assert there are no gaps.
  - Run it locally now and paste the **real** output into `docs/QUALITY.md` (date, environment, numbers).

## Wrap up
- Explain:
  - the replay race and how the buffer + `lastSent` solve it (draw a sequence diagram in text)
  - heartbeat and backpressure
  - why serialise once
  - why the Redis bus is used even with one instance
- Security: origin check, payload limit, no client commands, slow-client drop, DoS considerations.
- 5 walkthrough Q&As, including "What breaks first at 100k fans?" (PLAN.md §12).
- Commits:
  1. `feat(realtime): redis-backed bus and websocket hub with subscribe-first replay`
  2. `test(realtime): replay race, reconnect and 50-client load test`

Stop: "✅ Phase 03 complete — ab push kar do". **Next is 03b (deploy), do not skip it.**
