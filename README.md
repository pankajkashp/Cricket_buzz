# Krikbuzz Live

[![CI](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml/badge.svg)](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml)

A real-time cricket match centre: every ball reaches every fan within a second, and a fan who loses the network catches up
without missing one. Fans predict the runs of the next over and climb a live leaderboard.

**Live: https://krikbuzz-live-wdc8.onrender.com** The demo match never stops: one ball every 2.5 seconds.

| Laptop | Phone |
|---|---|
| ![The live match on a laptop](docs/images/laptop.png) | ![The live match on a phone](docs/images/phone.png) |

## What a fan can do
- **Watch:** score, over by over chips, full scorecard and a feed with a line of commentary for every ball. No login needed.
- **Predict:** pick the runs of the next over before it starts. 10 points for the right range, 3 for the one next to it, live leaderboard.
- **Chat:** with every fan of the match. A word filter and an AI keep abuse out, in English, Hindi and Hinglish.
- **Ask the match:** type or speak a question such as "who is the top scorer?", "last wicket kaise gira?" or "kitne over bache hai?".
  The numbers come from our database, never from the AI. What the data cannot answer is refused.
- **Install it:** the app opens from the home screen, shows the last score without internet and can alert on wickets.

## Measured
| | Result |
|---|---|
| 50 fans on the live link, 45 s | 899 deliveries, 0 missing, 0 repeated, slowest 275 ms |
| Fans who use the whole page at the same time | 100 on a server as small as the free plan, 8000 on a laptop ([details](docs/SCALING.md)) |
| Automated tests | 367 server, 22 web, 66 browser, 13 contract, 21 attacks |
| Lighthouse, live match page on a phone profile | 99 performance, 100 accessibility, 100 best practices, 100 SEO |

How each number was measured: [docs/QUALITY.md](docs/QUALITY.md).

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
| G1 | Two servers, one match | done, shown locally (the free host runs one) | `realtime/bus.ts`, `simulator/persist.ts` | `integration/multi-instance`, `load/scale.ts` |
| G2 | Innings summary with 3 highlights | done | `modules/summary/` | `unit/summary`, `integration/summary` |
| Bonus | Installable, last score offline | done | [sw.js](apps/web/src/sw.js) | [offline](apps/web/e2e/offline.spec.ts) |
| Bonus | Wicket alerts | done, received in desktop Chrome, not tried on a phone | `modules/push/` | `integration/push` |
| Bonus | Voice questions, English and Hindi | done, tested with a replaced microphone | [voice.ts](apps/web/src/lib/voice.ts) | [voice](apps/web/e2e/voice.spec.ts) |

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

## Folders
```
apps/server/src    cricket (rules) · simulator · realtime (WebSocket) · modules (auth, matches, predictions, chat, ask, summary, push) · ai
apps/server/test   unit · integration · contract · attack · load · live (checks with the real AI)
apps/web/src       pages · components · store · lib · sw.js (offline and alerts)
docs               architecture, API, database, decisions, measured results, walkthrough
```

## Stack
Node, TypeScript, Express 5, `ws`, Prisma with Postgres, Redis (optional), Zod. React 19, Vite, Tailwind, Zustand, TanStack Query. Groq with Gemini as
second choice. Vitest, Playwright. Everything runs on free plans: Render and Supabase, both in Singapore.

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

## Pipeline
Every push runs the tests, a search for secrets and unsafe libraries, a code scan, and the running app with contract, browser, load and attack tests.
Render deploys only when everything is green. [How it works](docs/DEPLOYMENT.md)

## Known limits
- One free server: a restart closes all sockets; the browsers reconnect and replay. The free plan is small: about 100 active fans, measured on a copy with the same limits.
- The free AI quota is 100 requests a day per model. After that commentary and answers come from templates: right, but plainer.
- An email address is not verified.
- "Ask the match" takes each question on its own: "and his sixes?" gets the question which player is meant.
- Speech recognition and push depend on the browser. On an iPhone push needs the installed app, and voice may not work inside it.

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Decisions](docs/DECISIONS.md) · [Testing](docs/TESTING.md) ·
[Measured quality](docs/QUALITY.md) · [Scaling](docs/SCALING.md) · [Security review](docs/SECURITY_REVIEW.md) · [Deployment](docs/DEPLOYMENT.md) · [Walkthrough](docs/WALKTHROUGH.md) · [Design](docs/DESIGN.md)
