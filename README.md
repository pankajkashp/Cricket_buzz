# Krikbuzz Live

A real-time cricket match centre with AI: live scoreboard, ball-by-ball feed, over predictions with a leaderboard, fan chat with AI moderation, AI commentary and "Ask the match".

## Getting started

Requirements: Node 22+ (see `.nvmrc`), Postgres 16 and Redis 7 (Docker or Homebrew).

```bash
docker compose up -d        # or: brew services start postgresql@16 redis
cp .env.example .env        # then edit JWT_SECRET
npm install
npm run dev                 # http://localhost:4000/api/health
```

Other scripts: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

Project docs live in [`docs/`](docs/): the plan, the design spec and the requirement checklist.
