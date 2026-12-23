# Testing

| What | Command | Needs |
|---|---|---|
| Unit and integration tests, server | `npm test -w apps/server` | Postgres with the database `krikbuzz_test`; Redis for the bus and limiter tests |
| The same with coverage | `npm test -w apps/server -- --coverage` | the same |
| Unit tests, web | `npm test -w apps/web` | nothing |
| Browser tests, phone and laptop size | `npm run e2e -w apps/web` | a build, Postgres, Google Chrome |
| API contract, from the outside | `npm run test:contract -w apps/server` | a running server; `TARGET_URL` for another address |
| 21 attacks from the outside | `npm run test:attack -w apps/server` | a running server on this machine; never the live site |
| How many fans fit | `npx tsx test/load/capacity.ts --steps 100,500,1000` in `apps/server` | the same |
| 50 fans | `npx tsx test/load/ws-load.ts --clients 50 --duration 60 [--reconnect]` in `apps/server` | a running server |
| Two servers, one is killed | `npm run scale:demo -w apps/server` | a build, Postgres, Redis |
| AI, Redis and Postgres cut off | `npm run outage:demo -w apps/server` | the same |
| Quality of the real AI | the scripts in `apps/server/test/live` | AI keys; they use the free quota |

GitHub Actions runs all of this on every push, except the coverage, the two servers, the outages and the real AI, and Render deploys only when everything is green ([DEPLOYMENT.md](DEPLOYMENT.md)).

- Integration tests use the real app, a real database and real sockets. Only the AI and the push services are replaced, so no test needs the internet.
- The engine has a test per cricket rule, and invariants over many random games: for example, the score is always the sum of all balls.
- The load script checks every `seq` of every client: missing, repeated and out of order must be 0. Latency is measured against the
  time stored with the ball ("server") and against the first client that got it ("spread").

Results: [QUALITY.md](QUALITY.md).
