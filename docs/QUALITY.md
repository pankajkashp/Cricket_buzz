# Quality evidence
Real, measured results only. Each entry says when, where and how it was run.

## WebSocket load test (Phase 03)
22 Dec 2026, MacBook (server, Postgres, Redis and clients all on the same machine), Node 26, one instance, one ball every 2.5 s.
Script: `apps/server/test/load/ws-load.ts`.

| Run | Clients | Duration | Live deliveries | Missing | Duplicates | Server latency p50 / p95 / max | Under 1000 ms |
|---|---|---|---|---|---|---|---|
| Steady | 50 | 60 s | 1250 | 0 | 0 | 7 / 10 / 14 ms | 100% |
| `--reconnect` (every client dropped once) | 50 | 45 s | 867 | 0 | 0 | 9 / 14 / 17 ms | 100% |

This is a local result: it has no internet latency. The same script must be run against the deployed URL (Phase 03b).

## Database growth and cleanup (Phase 03)
22 Dec 2026, local Postgres 16, 6000 balls bowled through the real `recordDelivery`, one ~130-character commentary per ball.

| Table | Bytes per ball (indexes included) |
|---|---|
| Ball | 264 |
| Commentary | 291 |
| AiJob | 198 |
| **Total that accumulates** | **~750** |

One ball per 2.5 s = 34,560 balls a day ≈ **26 MB a day**, so 500 MB would fill in about 19 days.
With `BALL_RETENTION_HOURS=48` about 52 MB is kept. In 4 rounds of "bowl 1500 balls, delete, vacuum" the Ball table
settled (464 → 592 → 688 → 696 kB) because Postgres reuses the freed space.
The Game snapshot is rewritten on every ball; its dead copies are removed by autovacuum.

## Security checks (Phase 03)
Automated in `test/integration/security.test.ts`, `auth.test.ts`, `matches.test.ts` and `ws.test.ts`; also tried by hand on a
server running with `NODE_ENV=production`.

| Attack | Result |
|---|---|
| SQL injection, NUL bytes, path traversal, huge numbers in URLs | 400 |
| Signing up with `role: ADMIN` or `__proto__` | ignored / 400 |
| Forged token (`alg: none`, wrong secret), expired token, deleted user | 401 |
| Fan calling `/simulate` or `/metrics` | 403 |
| Password guessing on one account | 429 after 10 failures in 15 min |
| 1600 quick requests from one IP | 429 after about 1500 in a minute |
| 20 kB body / malformed JSON | 413 / 400 |
| WebSocket from another website | 403 on the upgrade |
| WebSocket flood / oversized frame / dead connection | closed 1008 / 1009 / terminated |
| Secrets in git history | none found (pattern scan) |

Known and accepted:
- `npm audit` reports 4 high advisories, all inside the Prisma CLI's own config loader (`deepmerge-ts`, `effect`).
  They need hostile config input; ours is our own file, and no request data reaches that code. The offered fix is Prisma 7, a breaking change.
- Rate limits trust one proxy hop (`trust proxy = 1`). The real number of hops must be checked on Render, otherwise a client could fake its IP.
- Anyone can open many sockets from one IP; only a total cap (5000) exists. Revisit in Phase 11.

## Predictions under load (Phase 04)
22 Dec 2026, same MacBook. Test: `test/integration/predictions.test.ts`.

- 10 identical requests at once from one fan: one 201, nine 409, one row.
- 2000 predictions from 50 parallel workers while a ball is bowled: the ball was stored in 16, 17 and 22 ms (3 runs).
- Two problems were found by these tests and fixed before commit:
  1. Locking the game row first in predictions and the match row first in the simulator could **deadlock** and fail a ball.
     Both sides now take the same lock first.
  2. With a `FOR SHARE` row lock, a burst of predictions delayed the next ball (670 ms measured). A shared/exclusive
     advisory lock has a fair queue, so the ball no longer waits for the whole burst.

## Chat and moderation (Phase 05)
23 Dec 2026, same MacBook, real Groq (`openai/gpt-oss-20b`). All 208 server tests pass.

- Word filter: 24 abusive samples blocked, 22 innocent cricket messages allowed (`test/unit/chat.filter.test.ts`).
- AI layer, 10 hand-written messages that the word filter lets through: 10 of 10 judged correctly, 276 to 587 ms each
  (`npx tsx test/live/moderation-eval.ts`). This is a small sample, not an accuracy figure. One case is a prompt injection.
- Running server, one fan: abuse 422 in 9 ms (no AI call), AI block 422 in 488 ms, 6th message 429 with `Retry-After`.
  Only the accepted messages reached the WebSocket and the history.
- 20 parallel hits on the Redis limiter: exactly 5 allowed.
- Load test with chat enabled, 50 clients for 30 s: 0 missing, 0 duplicate, slowest delivery 135 ms.

Known limits:
- Our Groq account allows 100 requests a day per model (read from its response headers). After that Gemini is asked if a
  key is set; otherwise only the word filter protects the chat until the quota returns.
- A word list can be bypassed with new spellings. The AI layer is the answer to that while it is available.
