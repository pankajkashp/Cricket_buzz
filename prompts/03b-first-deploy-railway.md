# Phase 03b — First deploy to Railway (do this on Day 2)
Getting the live link up early means every later phase is tested where the graders test.

## What I (the developer) do by hand
Claude Code: tell me these steps precisely, but never ask me to paste secrets into chat.
1. Railway → New Project → Deploy from GitHub repo.
2. Add the **PostgreSQL** and **Redis** plugins. Reference their URLs in the service variables (`DATABASE_URL=${{Postgres.DATABASE_URL}}`, `REDIS_URL=${{Redis.REDIS_URL}}`).
3. Set the variables:
   - `JWT_SECRET` (generate with `openssl rand -base64 48`)
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`
   - `CORS_ORIGINS`, `PUBLIC_URL`
   - `NODE_ENV=production`, `SIMULATOR_ENABLED=true`
   - `GROQ_API_KEY` (only from Phase 05 on)
4. Generate a public domain. The health check path is `/api/health`.

## What you (Claude Code) build
- **Dockerfile:**
  - multi-stage, Node 20 slim
  - `npm ci`, build the server (and later the web), prune dev deps, run as a non-root user
  - include the Prisma engines for Debian (`binaryTargets` if needed)
- Start command script `apps/server/scripts/start.sh`: `prisma migrate deploy` → the seed (idempotent) → `node dist/src/index.js`.
- `railway.json` (or `railway.toml`): builder Dockerfile, healthcheck path, restart policy ON_FAILURE.
- The server listens on `process.env.PORT` and binds `0.0.0.0`.
- Make sure WS works behind Railway's proxy: the same port, `wss://<domain>/ws`.
- `docs/DEPLOYMENT.md`: every step above, the env table and how to roll back.

## Verify on the live link (paste real outputs)
- `curl https://<domain>/api/health`
- `curl https://<domain>/api/matches` and `/api/matches/demo/balls?since=0&limit=5`
- `npx tsx test/load/ws-load.ts --url wss://<domain>/ws --match demo --clients 50 --duration 60` → append the results to `docs/QUALITY.md` as "Live — Railway".
- Wait 3 minutes and check that seq is still growing (the simulator is alive).

Commit: `chore(deploy): dockerfile, railway config and deployment guide`

Stop: "✅ Phase 03b complete — live link: <url> — ab push kar do".
