# Krikbuzz Live

[![CI](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml/badge.svg)](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml)

A real-time cricket match centre: every ball reaches every fan within a second, and a fan who loses the network catches up
without missing one. Fans predict the runs of the next over and climb a live leaderboard.

**Status:** the backend for login, live feed, realtime, predictions, fan chat, AI commentary and "Ask the match" is done and [live](https://krikbuzz-live-wdc8.onrender.com). The web app has every screen: live feed, scorecard with charts, predictions, chat, Ask, profile and admin.

## Requirements → code → tests
Code paths are under `apps/server/src/`, tests under `apps/server/test/`.

| | Requirement | Status | Code | Tests |
|---|---|---|---|---|
| M1 | Login, fan and admin roles | done | `modules/auth/`, `middleware/auth.ts` | `integration/auth`, `integration/security` |
| M2 | Every ball stored in order, correct scorecard | done | `cricket/engine.ts`, `simulator/persist.ts` | `unit/engine.*`, `integration/simulator` |
| M3 | Live to everyone, replay after reconnect | done | `realtime/hub.ts` | `integration/ws`, `load/ws-load.ts` |
| M4 | Predictions, scoring, leaderboard | done | `modules/predictions/` | `unit/predictions`, `integration/predictions` |
| M5 | Fan chat, rate limit, moderation | done | `modules/chat/`, `lib/slidingWindow.ts`, `ai/` | `unit/chat.filter`, `unit/slidingWindow`, `unit/ai`, `integration/chat`, `live/moderation-eval.ts` |
| M6 | AI commentary, "Ask the match" | done | `ai/commentary.ts`, `ai/worker.ts`, `modules/ask/` | `unit/commentary`, `unit/ask`, `integration/commentary`, `integration/ask`, `live/ask-smoke.ts` |
| M7 | Mobile web app | done | [apps/web](apps/web/src), [design](docs/DESIGN.md) | [browser tests](apps/web/e2e/fan.spec.ts), [socket](apps/web/test/matchSocket.test.ts), [scoreboard](apps/web/test/applyBall.test.ts), [serving](apps/server/test/unit/web.test.ts) |

Measured results, including the 50-client load test: [docs/QUALITY.md](docs/QUALITY.md).

## How it works
```
simulator ──1 transaction──▶ Postgres        (ball + seq + game snapshot)
    │ after the commit
    ▼
event bus ──▶ WebSocket hub ──▶ every fan    (Redis links several instances)
    │
    └─ in the background: score predictions, update the leaderboard, write commentary, delete old balls
```
The ball is always sent first. Everything slower runs behind it and cannot delay the feed.

## API
| Method and path | Who | |
|---|---|---|
| `GET /api/health` | all | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `/login` | all | `{ token, user }` |
| `GET /api/matches` | all | list with live score |
| `GET /api/matches/:id/state` | all | full scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | all | every ball after `seq`, ascending. Optional `limit` for pages |
| `WS /ws?matchId=<id>&since=<seq>` | all | missed balls, then live ones |
| `POST /api/matches/:id/predictions` | fan | `{ innings, over, bucket }`, `over` counts from 0 |
| `GET /api/matches/:id/leaderboard` | all | top 10, plus `me` when logged in |
| `POST /api/matches/:id/chat` | fan | `{ text }`; abuse gets 422, the 6th message in 10 s gets 429 |
| `GET /api/matches/:id/chat?before=<id>` | all | chat history, newest first |
| `GET /api/matches/:id/commentary?since=<seq>` | all | stored commentary lines, ascending |
| `POST /api/matches/:id/ask` | all | `{ question }`; returns `{ answer, intent, facts, evidence }` |
| `GET /api/matches/:id/summaries` | all | innings summaries with 3 highlights and their balls |
| `GET /api/push/public-key` | all | key for wicket notifications |
| `POST`, `DELETE /api/push/subscribe` | fan | switch the alerts of this browser on or off |
| `POST /api/matches/:id/simulate` | admin | `step`, `pause`, `resume`, `reset` |

## Run it locally
Node 22+, Postgres 16, Redis 7 (optional).

```bash
docker compose up -d        # or: brew services start postgresql@16 redis
cp apps/server/.env.example apps/server/.env   # then edit JWT_SECRET and ADMIN_*
npm install
npm run db:migrate -w apps/server
npm run db:seed -w apps/server
npm run dev                 # http://localhost:4000/api/matches
```

`npm test`, `npm run typecheck`, `npm run lint` and `npm run build` run the checks. The tests need a second database, `krikbuzz_test`.

## More
[Deployment](docs/DEPLOYMENT.md) · [Quality evidence](docs/QUALITY.md) · [Walkthrough notes](docs/WALKTHROUGH.md) · [Plan and decisions](docs/PLAN.md)
