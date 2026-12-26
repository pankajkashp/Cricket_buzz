# Krikbuzz Live

[![CI](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml/badge.svg)](https://github.com/pankajkashp/Cricket_buzz/actions/workflows/ci.yml)

A real-time cricket match centre by Pankaj. Every ball reaches every fan within a second, and a fan who loses the network misses none.

**[Open the live match](https://krikbuzz-live-wdc8.onrender.com)** · **[Watch the 2-minute demo](demo/krikbuzz-live-demo.mp4)** · [Architecture](docs/ARCHITECTURE.md) · [Walkthrough](docs/WALKTHROUGH.md)

| Laptop | Phone |
|---|---|
| ![The live match on a laptop](demo/screenshots/laptop-match.png) | ![The live match on a phone](demo/screenshots/phone-match.png) |

## Highlights
- **No ball is lost.** Reconnect after a dead signal and the missed balls are replayed. 50 fans on the live site: 899 deliveries, 0 missing, 0 repeated, slowest 275 ms.
- **Predict and climb.** Pick the runs of the next over before it starts; the leaderboard moves when the over ends.
- **See who is ahead.** Chance to win after every ball and the balls that turned the match, calculated by our own code.
- **An AI that cannot invent numbers.** "Ask the match" in English, Hindi or Hinglish, typed or spoken. The numbers come from the database; what the data cannot answer is refused.
- **Safe fan chat.** A word filter and an AI check every message first.
- **Works like an app.** Installs on the phone, shows the last score offline, can alert on wickets.
- **Tested.** 382 server, 31 web and 74 browser tests, plus contract, load and attack tests on every push. Lighthouse on a phone profile: 99 / 100 / 100 / 100.

More pictures: [demo/screenshots](demo/screenshots). The video shows a laptop and a phone side by side, recorded on a local copy with the same code as the live site.

## Feature status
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
| Extra | Chance to win, turning points, share the score | done | `cricket/winChance.ts`, [SwingChart.tsx](apps/web/src/components/SwingChart.tsx) | `unit/winChance`, `integration/matches`, [line](apps/web/test/swing.test.ts), [browser](apps/web/e2e/fan.spec.ts) |
| G1 | Two servers, one match | done, verified locally; the live site runs one server | `realtime/bus.ts`, `simulator/persist.ts` | `integration/multi-instance`, `load/scale.ts` |
| G2 | Innings summary with 3 highlights | done | `modules/summary/` | `unit/summary`, `integration/summary` |
| Bonus | Installable, last score offline | done | [sw.js](apps/web/src/sw.js) | [offline](apps/web/e2e/offline.spec.ts) |
| Bonus | Wicket alerts | done, received in desktop Chrome, on a phone not tried yet | `modules/push/` | `integration/push` |
| Bonus | Voice questions, English and Hindi | done, works on a phone | [voice.ts](apps/web/src/lib/voice.ts) | [voice](apps/web/e2e/voice.spec.ts) |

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

## Engineering decisions
| Problem | Decision | Why |
|---|---|---|
| A fan comes back after a dead signal | Every ball has a number (`seq`), given in the same transaction that stores it. The browser asks for everything after its last one | The database is the truth, so a crash or a lost message cannot create a gap |
| A slow AI could delay the score | Store, send, and only then commentary, points and clean-up | The feed never waits for anything outside |
| An AI invents statistics | It picks a question type from a fixed list; our own query calculates. A sentence with an unknown number or name is thrown away | The AI never sees the database and cannot change a number |
| Two picks for one over, or a late pick | A unique key in the database, and one lock shared by picks and balls | Correct even if two requests arrive in the same millisecond |
| Hundreds of fans load the scorecard after an over | One database read answers all of them | It was the first thing to break in the load test |
| Two servers bowl the same match | Whoever takes the database lock bowls; no leader | If one dies, the other bowls the next ball |

All decisions: [docs/DECISIONS.md](docs/DECISIONS.md).

## Capacity, honestly
| Where | Fans on the whole page at once | What it says |
|---|---|---|
| Copy with the limits of the free plan (0.1 processor, 512 MB) | 100 passed, 200 did not | **The number to expect from the live site** |
| One laptop, server and fans on the same machine | 8000 passed | A **local load test** of the code, not the capacity of the live site |
| Live site | 50 open sockets, nothing missing | Measured for real, but not pushed to its limit |

**Servers:** the live site runs **one** server, because the free plan has one. Two servers on one match, with one of them killed, were verified **locally** only.
Method and all numbers: [docs/SCALING.md](docs/SCALING.md), [docs/QUALITY.md](docs/QUALITY.md).

## Test logins
| Role | How |
|---|---|
| Visitor | Score, feed, scorecard and leaderboard need no login |
| Fan | Open **Sign in** on the live link and create an account there. Any email works, no confirmation mail is sent |
| Admin | Nobody can sign up as admin. The account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` when the database is seeded. The live password is not written here because this repository is public. On your own machine you choose both in `.env` |

## Stack and pipeline
Node, TypeScript, Express 5, `ws`, Prisma with Postgres, Redis (optional), Zod. React 19, Vite, Tailwind, Zustand, TanStack Query. Groq and Gemini.
Everything runs on free plans: Render and Supabase, both in Singapore. Every push runs all tests, a search for secrets and a code scan; Render deploys
only when everything is green ([how](docs/DEPLOYMENT.md)).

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

Every setting is explained in [`apps/server/.env.example`](apps/server/.env.example). The AI keys are optional: without them commentary and answers
come from templates and chat uses the word filter only.

## Known limits
- One free server: a restart closes all sockets; the browsers reconnect and replay.
- The free AI quota is 100 requests a day per model. After that commentary and answers come from templates: right, but plainer.
- An email address is not verified.
- Wicket alerts were received in desktop Chrome; on a phone they are not tried yet. On an iPhone they need the installed app.
- "Ask the match" takes each question on its own: "and his sixes?" gets the question which player is meant.

## AI usage log
Krikbuzz Live is Pankaj's solo project. Pankaj planned the phases, wrote the prompts, took the decisions, set up the hosting and tested on a real phone.
**Claude Code** was the AI tool for code, tests, documentation and commits, one phase at a time.

| Day | Pankaj's decisions and findings | Done with AI |
|---|---|---|
| 21 Dec | Free hosting only; light and dark theme; turned down the first fonts and blue colours | Plan review, design proposals, project setup, database schema |
| 22 Dec | Old balls are deleted after a while, accounts stay | Cricket rules, simulator, API, replay, predictions, with tests |
| 23 Dec | Score visible without login. Found on the phone: second question got no answer, voice stopped, unclear sign up error | Chat, commentary, Ask, web app, alerts, voice, offline mode, security review, load tests, pipeline |
| 24 Dec | Went through the submission list | Check against the list, data model document |
| 25 Dec | Tried voice on the phone, asked for a check of all texts | Small-phone and voice fixes |
| 26 Dec | What would a funded startup have that is missing here? City names for the teams, honest capacity numbers, a demo video | Chance to win, turning points, share button, video, shorter README |

Inside the app, **Groq** (with **Gemini** as second choice) writes commentary, understands questions and checks chat. Our code checks what it writes ([how](docs/ARCHITECTURE.md#the-ai-only-gets-facts)).

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Decisions](docs/DECISIONS.md) · [Testing](docs/TESTING.md) ·
[Measured quality](docs/QUALITY.md) · [Scaling](docs/SCALING.md) · [Security review](docs/SECURITY_REVIEW.md) · [Deployment](docs/DEPLOYMENT.md) · [Walkthrough](docs/WALKTHROUGH.md) · [Design](docs/DESIGN.md)
