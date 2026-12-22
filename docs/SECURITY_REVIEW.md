# Security review, 23 December

Status: **pass** = was right already, **fixed** = changed in this review, **accepted** = known risk with a reason.

| Area | Check | Status | Where |
|---|---|---|---|
| Login | Passwords are stored as argon2id hashes | pass | `modules/auth/password.ts` |
| Login | JWT: only HS256, issuer checked, 24 h, secret of at least 32 characters | pass | `modules/auth/token.ts`, `config.ts` |
| Login | Signup always creates a FAN; the role is read from the database on every request | pass | `modules/auth/service.ts`, `middleware/auth.ts` |
| Login | Login gives the same answer and does the same work for an unknown email | pass | `modules/auth/service.ts` |
| Login | Signup says that an email is taken, so it can be tested whether someone has an account | accepted | needed for a usable form; the limit per IP slows it down |
| Login | Password guessing: 10 failures per email and IP, 100 tries per IP, in 15 minutes | pass | `middleware/rateLimit.ts` |
| Login | The token is in `localStorage`, readable by an injected script | accepted | the API contract asks for a Bearer token; strict CSP, no inline scripts |
| Input | Zod on every route with input; body at most 10 kB; `since` and `limit` bounded | pass | `modules/*/schemas.ts`, `app.ts` |
| Input | No SQL built from strings (`$queryRawUnsafe` is not used) | pass | searched in the whole source |
| Input | Push addresses come from clients: only known push services (against SSRF) | pass | `modules/push/schemas.ts` |
| Page | CSP allowed fonts and styles from any https host | fixed | `app.ts`: only our own address |
| Page | HSTS, no `x-powered-by`, no framing, no `dangerouslySetInnerHTML` | pass | `app.ts` |
| Page | CORS allow-list; errors never show internals | pass | `app.ts`, `middleware/errorHandler.ts` |
| Page | Database down gave a plain 500 | fixed | 503 with a clear message, `middleware/errorHandler.ts` |
| WebSocket | Origin check, 4 kB frames, 20 messages per second, heartbeat, slow clients dropped, 5000 in all | pass | `realtime/upgrade.ts`, `realtime/hub.ts` |
| WebSocket | One address could take all 5000 places | fixed | 300 per address, `realtime/upgrade.ts` |
| WebSocket | The token is in the address of the socket | accepted | browsers cannot send headers there; we never log that address |
| AI | The model never writes SQL and never sees keys; every number and name is checked | pass | `modules/ask`, `ai/commentary.ts`, `modules/summary/write.ts` |
| AI | Prompt injection gets the fixed "cannot answer" text | pass | `test/integration/ask.test.ts` |
| AI | Limits per fan for Ask and chat | pass | `lib/slidingWindow.ts` |
| Secrets | Not in git (history searched for key patterns), not in the web bundle | pass | `.gitignore`, `.env.example` |
| Libraries | `npm audit`: 4 high in the Prisma command line tool | fixed | `overrides` in `package.json`, now 0 |
| Outages | AI, Redis and Postgres each cut while the server runs | pass | `test/load/outage.ts`, results in `QUALITY.md` |

300 sockets per address and not 20: a load test with 50 fans, a college or an office comes from one address.
