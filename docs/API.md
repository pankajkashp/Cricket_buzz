# API

Base address: `https://krikbuzz-live-wdc8.onrender.com`. JSON in and out. Login is `Authorization: Bearer <token>`.
Errors always look like `{ "error": { "code": "…", "message": "…" } }`.
`innings` is 1 or 2. `over` counts from 0: ball "3.2" is in `over` 3.

| Method and path | Login | Success | Errors besides 400 and 429 |
|---|---|---|---|
| `GET /api/health` | | 200 `{ status: "ok" }` | |
| `POST /api/auth/signup` `{ email, password, name }` | | 201 `{ token, user }` | 409 `EMAIL_TAKEN` |
| `POST /api/auth/login` `{ email, password }` | | 200 `{ token, user }` | 401 `INVALID_CREDENTIALS` |
| `GET /api/auth/me` | yes | 200 `{ user }` | 401 |
| `GET /api/matches` | | 200 `{ matches }` | |
| `GET /api/matches/:id` | | 200 one match | 404 |
| `GET /api/matches/:id/state` | | 200 full scorecard, `lastSeq`, `predictionWindow` | 404 |
| `GET /api/matches/:id/balls?since=<seq>` | | 200 `{ balls }`, every ball after `since`. `limit` (at most 5000) gives one page; then use `hasMore` and `nextSince` | 404 |
| `GET /api/matches/:id/overs` | | 200 `{ overs }`, runs and wickets per over | 404 |
| `GET /api/matches/:id/swing` | | 200 `{ gameId, points, moments }`: the chance of the side that batted first after every ball (0 to 1), and the 3 balls that changed it most | 404 |
| `GET /api/matches/:id/commentary?since=<seq>` | | 200 `{ commentary }` | 404 |
| `GET /api/matches/:id/summaries` | | 200 `{ summaries }`, each with 3 highlights | 404 |
| `POST /api/matches/:id/predictions` `{ innings, over, bucket }` | yes | 201 `{ prediction }` | 401, 404, 409 `PREDICTION_LOCKED`, `ALREADY_PREDICTED`, `GAME_NOT_LIVE` |
| `GET /api/matches/:id/predictions/window` | | 200 `{ window }`, the over that is open, or null | 404 |
| `GET /api/matches/:id/predictions/me?scope=game\|all` | yes | 200 `{ predictions }` | 401, 404 |
| `GET /api/matches/:id/leaderboard` | optional | 200 `{ leaderboard }`, plus `me` with a login | |
| `POST /api/matches/:id/chat` `{ text }` | yes | 201 `{ message }` | 401, 404, 422 `MESSAGE_BLOCKED` |
| `GET /api/matches/:id/chat?before=<id>&limit=50` | | 200 `{ messages }`, newest first | 404 |
| `POST /api/matches/:id/ask` `{ question }` | optional | 200 `{ answer, intent, facts, evidence }` | 404 |
| `POST /api/matches/:id/simulate` `{ action }` | admin | 200 `{ ok, action, lastSeq, status }` | 401, 403, 404 |
| `GET /api/push/public-key` | | 200 `{ publicKey }` | |
| `POST /api/push/subscribe` `{ endpoint, keys }` | yes | 201 `{ ok }` | 401 |
| `DELETE /api/push/subscribe` `{ endpoint }` | yes | 200 `{ ok }` | 401 |
| `GET /api/metrics` | admin | 200 sockets, messages, dropped clients | 401, 403 |

- `bucket` is `"0-5"`, `"6-10"` or `"11+"`. Only the next over is open; another one gives 400 `INVALID_OVER`.
- `action` is `step` (default), `pause`, `resume` or `reset`.
- 503 `UNAVAILABLE` means that the database cannot be reached.

| Limit | |
|---|---|
| Whole API | 1500 requests a minute per address |
| Signup and login | 100 in 15 minutes per address; 10 failed logins per email and address |
| Chat | 5 messages in 10 seconds per fan |
| Ask | 10 questions a minute per fan or address |
| Sockets | 300 per address, 5000 per server |

## WebSocket
`/ws?matchId=<id>&since=<seq>&token=<token>`. `token` is optional and adds the fan's own results. Without `since` only new balls come.
The client sends only `{"type":"ping"}`.

| `type` | When | Fields |
|---|---|---|
| `ball` | every ball, first the missed ones | see below |
| `replay_complete` | the missed balls are sent | `lastSeq` |
| `commentary` | seconds after its ball | `seq`, `text`, `source` (`AI` or `FALLBACK`) |
| `leaderboard` | after an over with predictions | `top`, `updatedAt` |
| `prediction_scored` | only to the fan | `innings`, `over`, `bucket`, `status`, `actualRuns`, `points` |
| `chat` | a new message | `message` |
| `innings_summary` | after an innings | `gameId`, `innings` |
| `pong` | answer to a ping | |

```json
{ "type": "ball", "seq": 1, "matchId": "demo", "innings": 1, "over": 0, "ballInOver": 1, "isLegal": true,
  "striker": { "id": "gng-01", "name": "Anirudh Tripathi" }, "nonStriker": { "id": "gng-02", "name": "Shashank Upadhyay" },
  "bowler": { "id": "dec-06", "name": "Harsha Bandaru" }, "batRuns": 0, "extra": null, "totalRuns": 0, "wicket": null, "freeHit": false,
  "score": { "runs": 0, "wickets": 0, "overs": "0.1", "legalBalls": 1, "runRate": 0, "target": null, "required": null, "rrr": null },
  "events": { "overEnd": false, "inningsEnd": false, "gameEnd": false }, "result": null, "ts": "2026-12-22T05:21:47.152Z" }
```
Refused upgrades: 400 bad query or unknown match, 403 another website, 429 too many from one address, 503 server full.
