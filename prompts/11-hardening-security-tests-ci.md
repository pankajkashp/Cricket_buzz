# Phase 11 — Hardening: security review, full test suite, CI
If `docs/SECURITY.md` exists, it is the checklist for Part A — go through it point by point.

## Part A — Security review (report first, then fix)
Audit the whole repo and produce `docs/SECURITY_REVIEW.md` as a table: area | check | status (pass/fixed/accepted risk) | file reference. Cover at least:
- **Auth:**
  - argon2id parameters
  - JWT secret length/alg pinning (`algorithms: ['HS256']`), expiry and issuer
  - no role escalation path
  - user enumeration
  - auth rate limit
- **Input:**
  - Zod on every route (list them)
  - body size
  - `since`/`limit` bounds
  - no raw SQL string-building (grep `$queryRawUnsafe` → must be none)
- **Output and web:**
  - helmet CSP (`connect-src` self + wss), HSTS in production, no `x-powered-by`
  - CORS allow-list
  - no `dangerouslySetInnerHTML`
  - error handler hides internals
- **WebSocket:** origin, maxPayload, client message policy, heartbeat, slow-client drop, connection cap per IP (add one, e.g. 20).
- **AI:**
  - injection tests
  - output validators
  - per-user limits
  - the key is only on the server (grep the web bundle for `GROQ`)
- **Secrets:** `.env` ignored, `.env.example` complete, no secrets in the git history (`git log -p | grep -i "api_key\|secret"` sanity check).
- **Dependencies:** `npm audit --omit=dev`; fix the highs or document them.
- **Availability:** what happens when Postgres/Redis/Groq each go down (test each one locally and document the behaviour).

Fix everything that is "fail" unless it is a documented accepted risk.

## Part B — Test suite completeness
Make sure the following exist and pass. Add what is missing. Group them by `test/unit`, `test/integration`, `test/load`, `apps/web/e2e`:
- **Auth and data:** auth, authorization, contract shapes
- **Cricket:** scoring, strike rotation, legal deliveries, extras, innings transitions, match completion, server restart recovery
- **Predictions:** locking, duplicates, concurrency, scoring idempotency
- **Chat and AI:** chat rate limiting, moderation, grounded answers, commentary validator
- **Realtime:** WS replay race, duplicates, reconnect, the 50-client load, multi-instance

Add `test/contract/contract.test.ts`. It hits a running base URL (env `BASE_URL`) and checks **every endpoint in the CLAUDE.md contract** for exact status codes and shapes: signup/login → token+user, health exact body, `/matches` shape, `/balls?since`, the WS first message has `type:"ball"` and an integer seq, predictions bucket validation, leaderboard, chat 201/422/429, ask → answer, simulate 401/403/200. Run it against the live link.

Add coverage (`vitest --coverage`); report the real % for `src/cricket`, `src/modules`, `src/realtime`.

## Part C — CI
- `.github/workflows/ci.yml`:
  - on push/PR
  - Postgres + Redis service containers
  - `npm ci` → typecheck → lint → unit + integration tests → build web and server
  - cache npm
- A badge in the README.
- Optional: a workflow_dispatch job that runs the contract test against the live URL.

## Wrap up
- Paste the real test summary, coverage and the CI run status.
- Commits:
  1. `chore(security): security review fixes and documented risks`
  2. `test: contract tests against live url and coverage`
  3. `ci: github actions for typecheck, tests and build`

Stop: "✅ Phase 11 complete — ab push kar do".
