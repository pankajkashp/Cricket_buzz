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
- **See who is ahead:** the chance to win after every ball, a graph of the whole match and the balls that turned it. Calculated by our own code, not by an AI.
- **Predict:** pick the runs of the next over before it starts. 10 points for the right range, 3 for the one next to it, live leaderboard.
- **Chat:** with every fan of the match. A word filter and an AI keep abuse out, in English, Hindi and Hinglish.
- **Ask the match:** type or speak a question such as "who is the top scorer?", "kaun jeetega?" or "kitne over bache hai?".
  The numbers come from our database, never from the AI. What the data cannot answer is refused.
- **Install it:** the app opens from the home screen, shows the last score without internet and can alert on wickets.

## Measured
| | Result |
|---|---|
| 50 fans on the live link, 45 s | 899 deliveries, 0 missing, 0 repeated, slowest 275 ms |
| Fans who use the whole page at the same time | 100 on a server as small as the free plan, 8000 on a laptop ([details](docs/SCALING.md)) |
| Chance to win, checked on 6,245 simulated games | sides given 70 to 80 % (74.8 on average) won 74.2 % of the time |
| Automated tests | 382 server, 31 web, 74 browser, 13 contract, 21 attacks |
| Lighthouse, live match page on a phone profile | 99 performance, 100 accessibility, 100 best practices, 100 SEO |

How each number was measured: [docs/QUALITY.md](docs/QUALITY.md).

## Feature status
Every requirement with its code and its tests. Code paths are under `apps/server/src/`, tests under `apps/server/test/`.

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
| G1 | Two servers, one match | done, shown locally (the free host runs one) | `realtime/bus.ts`, `simulator/persist.ts` | `integration/multi-instance`, `load/scale.ts` |
| G2 | Innings summary with 3 highlights | done | `modules/summary/` | `unit/summary`, `integration/summary` |
| Bonus | Installable, last score offline | done | [sw.js](apps/web/src/sw.js) | [offline](apps/web/e2e/offline.spec.ts) |
| Bonus | Wicket alerts | done, received in desktop Chrome, not tried on a phone | `modules/push/` | `integration/push` |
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

Every setting is explained in [`apps/server/.env.example`](apps/server/.env.example). The AI keys are optional: without them commentary and answers
come from templates and chat uses the word filter only.

## Test logins
| Role | How |
|---|---|
| Visitor | Score, feed, scorecard and leaderboard need no login |
| Fan | Open **Sign in** on the live link and create an account there. Any email works, no confirmation mail is sent |
| Admin | Nobody can sign up as admin. The account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` when the database is seeded. The live password is not written here because this repository is public. On your own machine you choose both in `.env` |

## Pipeline
Every push runs the tests, a search for secrets and unsafe libraries, a code scan, and the running app with contract, browser, load and attack tests.
Render deploys only when everything is green. [How it works](docs/DEPLOYMENT.md)

## Known limits
- One free server: a restart closes all sockets; the browsers reconnect and replay. The free plan is small: about 100 active fans, measured on a copy with the same limits.
- The free AI quota is 100 requests a day per model. After that commentary and answers come from templates: right, but plainer.
- An email address is not verified.
- "Ask the match" takes each question on its own: "and his sixes?" gets the question which player is meant.
- Speech recognition and push depend on the browser. On an iPhone push needs the installed app, and voice may not work inside it.

## AI usage log
Krikbuzz Live is Pankaj's solo project, with one owner. Pankaj made the plan and the prompts for each phase, took the decisions, set up the hosting and
the keys, and tested the app on a phone. The AI tool was **Claude Code**, used for code, tests, documentation and commits.

| Day | Built with Claude Code | Pankaj's decisions and findings |
|---|---|---|
| 21 Dec | Reviewed the plan, design proposals, project setup, database schema | Free hosting only, light and dark theme; turned down the first fonts and blue colours as looking AI-made |
| 22 Dec | Cricket rules, simulator, REST API, WebSocket replay, predictions, each with tests | Old balls are deleted after a while, accounts stay |
| 23 Dec | Chat, commentary, "Ask the match", web app, alerts, voice, offline mode, deployment files, security review, load and attack tests, pipeline | Score visible without login, highlighted headings. Found on the phone: the second question got no answer, voice stopped, the sign up error was unclear |
| 24 Dec | Check against the submission list, this log, the data model in the architecture document | Sent the submission list |
| 25 Dec | Went through the live site on four phone sizes; score on one line on small phones, two voice fixes for Android and iPhone | Asked to look for what is left |
| 26 Dec | Compared the app with large cricket apps; chance to win, turning points, share button | Asked what a funded startup would have that this app lacks |

Guidance files for the AI: the `frontend-design`, `ui-ux-pro-max` and `karpathy-guidelines` skills.

Inside the app, **Groq** and **Gemini** write commentary and innings summaries, understand questions and check chat messages. Our code checks what
they write before a fan sees it ([how](docs/ARCHITECTURE.md#the-ai-only-gets-facts)).

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Decisions](docs/DECISIONS.md) · [Testing](docs/TESTING.md) ·
[Measured quality](docs/QUALITY.md) · [Scaling](docs/SCALING.md) · [Security review](docs/SECURITY_REVIEW.md) · [Deployment](docs/DEPLOYMENT.md) · [Walkthrough](docs/WALKTHROUGH.md) · [Design](docs/DESIGN.md)
