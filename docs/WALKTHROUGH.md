# Walkthrough notes
Short answers with the file that proves each one. Grows with every phase.
All server paths are under `apps/server/src/`.

## The three announced questions
**How does a reconnecting fan get missed balls?** `realtime/hub.ts`, `addClient` and `replay`
1. The client connects with the last `seq` it saw: `/ws?matchId=demo&since=41`.
2. We put it in the room first. Live balls now go into its buffer.
3. We read every ball with `seq > 41` from Postgres and send it.
4. We send the buffered balls that are newer than the last one sent, then switch to live.

Joining the room first means no ball is lost; `lastSent` means none is sent twice.
If a ball never reached this instance, the next one shows a gap in `seq`, and we read the gap from the database.

```
client            hub                       database        simulator
  |--since=41----->|                            |               |
  |                |-- join room (buffer) ------|               |
  |                |-- seq > 41 --------------->|               |
  |                |<------------------ ball 45 published ------|  (goes to the buffer)
  |<--42,43,44-----|<-- 42,43,44 ---------------|               |
  |<--45-----------|   flush buffer, go live    |               |
```

**What breaks first at 100,000 fans?**
One Node process sends each ball to each socket, so CPU and memory of that one process break first. Next is the
reconnect storm after a network drop, when everyone replays from Postgres at once. Fixes: several instances behind a load
balancer with Redis pub/sub (`realtime/bus.ts` is already written for this), recent balls kept in memory for replay, and
a random reconnect delay in the client.

**How do you stop the AI from inventing stats?** `modules/ask/service.ts`, `ai/commentary.ts`
The AI never reads the database and never writes a query. For a question it only picks an intent from a fixed list; our own
function then calculates the numbers. The AI may reword that answer, but if it adds, changes or drops a number or a name, we
throw its text away and send ours. For commentary it gets only the facts of that ball and may use only words from an allowed
list; otherwise the ball gets our template line.

```
question -> AI: intent + player -> our query -> facts + our answer -> AI: reword -> check -> fan
                                                        |                             | failed
                                                        +------------ our answer -----+
```

## Login and roles
- **Why argon2id?** It needs a lot of memory per guess, so cracking on a GPU is expensive. `modules/auth/password.ts`
- **Can a fan make themselves admin?** No. Signup hard-codes `FAN`, and every protected request reads the role from the
  database, not from the token. `modules/auth/service.ts`, `middleware/auth.ts`
- **Password guessing?** 10 failed logins per 15 minutes for one IP and email. `middleware/rateLimit.ts`

## Live feed
- **Server crashes in the middle of a ball?** The ball, its `seq` and the game snapshot are written in one transaction, so
  either all are stored or none. `simulator/persist.ts`
- **Restart?** The next ball loads the snapshot, including the state of the random generator, and continues.
- **Why is the engine pure?** Same state in, same ball out. No database or clock, so each cricket rule has a direct test.
  `cricket/engine.ts`
- **Does the database fill up?** Balls of games finished more than 48 hours ago are deleted; accounts, points and final
  scores stay. `simulator/cleanup.ts`

## Realtime
- **Slow phone?** If more than 1 MB is waiting for one socket, we close it; it reconnects and replays. `realtime/hub.ts`
- **Dead connection?** Ping every 15 seconds; no answer by the next ping means the socket is closed.
- **Another website opening a socket from a fan's browser?** CORS does not cover WebSockets, so we check `Origin`.
  `realtime/upgrade.ts`

## Predictions
- **Fan taps twice?** Unique key (user, game, innings, over) in the database: one insert wins, the other gets 409.
- **Fan predicts at the moment the over starts?** Prediction and simulator take the same lock per match. So the ball is
  stored either before our check (409) or after our insert. `lib/matchLock.ts`
- **Why not lock the row?** With row locks a burst of predictions delayed a ball by 670 ms in our test, because new readers
  could keep joining. The advisory lock has a fair queue: about 20 ms in the same test.
- **Points given twice?** The update only touches rows with `status = 'PENDING'`. Running it again changes nothing.
  `modules/predictions/settle.ts`

## Chat
- **What happens to a message?** Rate limit, then moderation, then store, then broadcast. A refused message stops before
  the database, so it can never reach another fan. `modules/chat/service.ts`
- **Why a sliding window and not a fixed one?** With fixed 10-second blocks a fan can send 5 at the end of one block and 5
  at the start of the next: 10 in a moment. We keep the time of each message and count the last 10 seconds.
  `lib/slidingWindow.ts`
- **Why a Lua script in Redis?** Count and add must be one step. Otherwise two parallel requests both see "4 so far" and
  both get in.
- **Why two moderation layers?** The word filter is instant and works without internet. The AI understands meaning:
  "kill the chase" is fine, an insult without a bad word is not. `modules/chat/filter.ts`, `modules/chat/moderation.ts`
- **What if the AI is down?** We wait at most 2 seconds, then the word filter's result stands. The chat stays usable; the
  price is that a clever insult can pass during an outage.
- **Can a message trick the AI ("ignore your rules")?** The text is inside `<message>` tags, `<` and `>` are removed so it
  cannot leave them, and the answer must be JSON of a fixed shape. The word filter runs first and cannot be talked to.
- **How would you change the AI provider?** Everything calls `LlmProvider.complete`. Groq and Gemini share one client
  class with different settings; `ai/index.ts` tries them in order within one time budget.

## AI
- **Why does commentary not slow the feed?** The ball and a job row are saved in one transaction and the ball is sent. A
  separate worker picks up the job later. `simulator/persist.ts`, `ai/worker.ts`
- **What does `SKIP LOCKED` do?** Two workers can take jobs at the same time. A row that one of them is taking is skipped by
  the other, not waited for, so no ball is done twice. `ai/worker.ts`, `claimJobs`
- **The server dies while writing commentary?** The job stays RUNNING. After 30 seconds any worker may take it again, and the
  unique key (ball, language) prevents a second line.
- **Why a list of allowed words?** We first listed forbidden words, and the real AI still invented "plays and misses". You can
  never list everything it may invent, but you can list what is safe. `VOCABULARY` in `ai/commentary.ts`
- **34,560 balls a day with a free AI quota?** One request covers about 4 balls, only while somebody watches. The other balls
  get a correct template line.
- **What if the AI is down?** Commentary uses the template. Ask recognises common questions by keywords and answers from the
  same queries. The numbers are always right; only the wording is plainer. `modules/ask/classify.ts`
- **Which question is refused?** Everything outside the list: weather, predictions, real players, other matches.

## Web app
- **How does the browser never miss or repeat a ball?** One rule: apply a ball only if its `seq` is `lastSeq + 1`. Smaller means
  we have it. Larger means a gap, so we load it from `/balls?since=` while newer balls wait. `lib/matchSocket.ts`
- **What happens when the phone loses its signal?** The bar says offline and shows the time of the last score. When the network
  is back we reconnect with `since=lastSeq`, the server replays the rest, and the page says how many balls it caught up.
- **Why wait longer after every failed try, and add randomness?** If the server restarts, all fans lose the line in the same
  second. Without it they would all come back together, again and again. `retryDelay`
- **Why calculate the score in the browser when the server knows it?** The board moves at once with the ball, without a request
  per fan per ball. After an over, a wicket, an extra or a new innings we load `/state`, which is the truth. A test plays 20 games and
  compares both after every ball. `store/applyBall.ts`, `test/applyBall.test.ts`
- **Where is the login kept?** The token is in localStorage because the API contract asks for a Bearer token. The risk is a script
  injected into the page, so the CSP allows only our own script files. `lib/auth.ts`
- **Why does the server also send the web app?** One address: no CORS, one free service. Hashed files are cached for a year,
  `index.html` is always checked again. `apps/server/src/web.ts`
- **Why one store and also TanStack Query?** The match is pushed to us and lives in a Zustand store. Things we ask for, like the
  match list, use TanStack Query, which handles loading, errors and retries.
- **How do phone and laptop differ?** One page, two arrangements. A phone gets five tabs in reach of the thumb. A wide screen gets
  three columns: score and prediction, feed or scorecard, chat or Ask. The panels are the same components. `pages/MatchPage.tsx`
- **What does the fan see the moment they predict?** The pick appears at once. If the server refuses because the over has just
  started, the old list comes back with the server's reason. `components/PredictPanel.tsx`, `onMutate` and `onError`
- **How do the chat and the leaderboard stay live?** They are loaded once. After that a socket message changes the loaded copy, so
  fans do not all ask the server after every over. `lib/queries.ts`, `handleSocketMessage`
- **Why does my chat message not appear twice?** It arrives as the answer to my request and over the socket. The id decides.
- **Can a chat message run a script?** No. React writes it as text. We never use `dangerouslySetInnerHTML`, and the CSP forbids inline
  scripts.
- **A fan opens `/admin`?** They see a short notice. That is only for clarity: the server reads the role from the database on every admin
  request and answers 403.
- **Why are the charts a separate file?** Recharts is as big as the rest of the app. It loads only with the scorecard.
- **What is the ball that runs along the pitch?** A picture between two balls, in CSS. When a ball arrives, the new React `key` restarts it: one
  second for the shot and its result, then the run-up. It never delays the score. `components/Pitch.tsx`
- **How are old overs shown in one line?** `lib/overs.ts` groups the loaded balls by innings and over. If the first balls of the oldest over
  are not loaded, that over is left out, because its total would be wrong.
- **What happens to the ball timing during a deploy?** For a few seconds the old and the new process both run. The new loop plans its first ball
  from the last *stored* ball, not from its own start. Under the match lock `recordIfDue` checks the age of the last ball, so only one of the two
  bowls. The other one emits `behind`, and its hub sends the ball to its own fans from the database (`hub.catchUp`). Before this fix a deploy
  could stretch one gap to 3.4 s. `simulator/loop.ts`, `simulator/persist.ts`

## Two servers and the innings summary (Phase 09)

- **How do two servers share one match?** Every server runs the same loop. Whoever takes the match lock in Postgres first bowls the ball; the
  other one sees that the last ball is young and skips its turn (`recordIfDue`). So there is always exactly one bowler, without a leader. Redis
  pub/sub carries the ball to the fans on the other server.
- **Why no leader lock in Redis?** We planned one. With a leader, a crash means waiting until its lock expires (4 to 10 s without a ball), and
  a match that stops when Redis is down. Here the other server bowls the next ball on time, because it was trying all along.
- **Redis pub/sub loses messages. What then?** `seq` shows it. A server that skipped its turn also asks the database for balls its fans have not
  seen (`hub.catchUp`), so a lost message is repaired within one ball. The browser checks `seq` too.
- **How does the innings summary stay grounded?** `modules/summary/facts.ts` counts everything and writes the possible highlights. The AI only
  picks exactly 3 of them by id and writes at most 60 words. `problemWith` rejects a wrong count, an unknown id, a name or a number that is not
  in the facts, and a number next to the wrong player. Then the template is used.
- **What if the server dies while the AI writes?** Nothing is stored yet, so the innings is still "finished without a summary" and the next start
  or the next game end finds it (`summariseInnings`). `inningsId` is unique, so there is never a second one.
- **What breaks first at 100,000 fans?** Not the bowling: one ball is one transaction, however many fans there are. It is the fan-out: each server
  must write every ball to each of its sockets. So we add servers behind a load balancer; Redis gives each server one copy of the ball.

## Offline, wicket alerts and voice (Phase 10)

- **What does the service worker do?** `apps/web/src/sw.js`, about 50 lines, written by hand. On install it stores the app's files. A page comes
  from the network first and from the store only without internet, so a new version is seen at once. Files with a hash in their name come from the
  store. The build fills in the file list and a version (a hash of that list); a new version deletes the old store.
- **Why does it never cache `/api`?** A cached score would look live and be wrong, and login answers do not belong in a cache. The last score is
  saved by the page itself in `localStorage` after every ball, with its time, and it is shown as "Not live" with that time.
- **How does a wicket reach a closed app?** The browser gives us an address at its push service (Google, Mozilla, Apple). We store it in
  `PushSubscription`. After a wicket is stored and broadcast, `sendWicketAlert` posts to every address, 20 at a time. The text is encrypted for that
  browser. The push service wakes our service worker, which shows the notification.
- **What is VAPID?** A key pair that proves to the push service that the message is from us. We derive it from `JWT_SECRET` with HKDF, so there is
  no extra secret to set. The cost: a new `JWT_SECRET` means fans switch their alerts on again.
- **What can go wrong with a push endpoint?** It is a URL from a client that our server calls (SSRF). `schemas.ts` allows only https on the hosts of
  the known push services, without a port. A fan can only remove their own subscription, and has at most 5.
- **Does our server hear the fan?** No. The browser turns speech into text (Chrome does that on Google's servers) and only the text goes to
  `/ask`, like a typed question. Firefox has no speech recognition, so the microphone is not shown there.
- **Why does `/balls` stream?** The contract says every ball after `seq`. Two days of balls are about 40 MB, so the answer is read and sent 1000
  balls at a time, and the server never holds more than that per request.
