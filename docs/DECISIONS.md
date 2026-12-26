# Decisions
Where the brief can be read in more than one way, this is what we chose.

1. **`GET /api/matches` shape** → `{ "matches": [ {id, title, status, teams, score, lastSeq} ] }`, matching the `{balls:[...]}` style.
2. **Over numbering** → 0-based, the same in balls and predictions.
3. **Prediction window**:
   - You can predict any over in the current innings that has not started yet, up to `currentOver + 1`.
   - Innings 2 over 0 can be predicted at any time during innings 1.
   - Innings 1 over 0 of a fresh game is not predictable, because no gap is allowed between balls.
   - "Over started" = its first delivery (legal or not) is stored.
   - Errors: 409 `PREDICTION_LOCKED`, 409 `ALREADY_PREDICTED`, 400 `INVALID_OVER`.
4. **Predictions are scoped to the current game**. The leaderboard sums points for the whole `demo` match (all games) and also returns the current-game rank of the caller if authenticated.
5. **Scoring trigger** → when the ball that completes the over is stored. Overs cut short by the innings ending → VOID.
6. **Chat moderation**:
   - First a fast deterministic filter (English/Hindi/Hinglish list + normalisation of l33t/spacing).
   - Then the LLM classifier with a 2 s timeout.
   - If the LLM fails, the deterministic result decides (fail-open after the filter). Documented trade-off: chat stays usable during a provider outage.
   - 422 body: `{error:{code:"MESSAGE_BLOCKED", message}}`.
7. **Rate limit** → a Redis sorted-set sliding window, 5 per 10 s per user per match. 429 with a `Retry-After` header.
8. **WS auth** → reading is public (the scoreboard is public). The client sends no commands except `ping`. An optional `token` query param links the socket to a user for personal events.
9. **`/simulate` body** → `{action: "step" | "pause" | "resume" | "reset"}`, default `"step"`. `reset` starts a new game; seq keeps increasing.
10. **`/balls` volume** → returns every ball after `since`, sent page by page so memory stays small. A client that wants pages adds `limit` (max 5000) and reads `hasMore` and `nextSince`.
11. **Commentary language** → English for every ball. Questions may be in English, Hindi or Hinglish.
12. **Teams/players** → fictional names (no real players), 4 teams rotating so demo games feel varied.
13. **Leaderboard ties** → more exact hits first, then whoever reached the score earlier. Only scored predictions count; VOID ones do not.
14. **Old balls** → balls of games that finished more than `BALL_RETENTION_HOURS` (48) ago are deleted, with their commentary and AI jobs, so the free 500 MB database never fills up. Users, predictions, chat, final scores and `lastSeq` are never touched. So `?since=0` starts at the oldest kept ball, not always at seq 1: clients must accept a gap at the start of a replay.
15. **AI commentary with a free quota** → our Groq account allows 100 requests a day per model, and we bowl about 34,560 balls a day.
    So one request covers the balls of 10 seconds (`COMMENTARY_BATCH_MS`), only while a fan is connected, on a model of its own.
    Every other ball gets the factual template line at once. A refused line is not asked again: the next batch is a better use of a request.
16. **Ask is open without login**, limited to 10 questions a minute per user or IP, because the required contract does not mention a token.
17. **Who bowls when two servers run** → whoever takes the database lock first; no leader and no leader lock (see [ARCHITECTURE.md](../ARCHITECTURE.md)).
18. **Innings summary** → written when an innings ends, at most 60 words and exactly 3 highlights chosen from a list that our code counted.
19. **Offline** → the last score this device saw, marked "Not live" with its time. Predict, chat and Ask are switched off until the connection is back.
20. **Email verification** → none: signup must return a token at once, and a free mail service would be one more thing that can fail.
