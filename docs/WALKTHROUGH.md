# Walkthrough notes
Short answers with the file that proves each one. Server paths are under `apps/server/src/`.

## Plan for the 20 minutes
Have open: the live site on laptop and phone, the repository, this file. If the internet fails, play `demo/krikbuzz-live-demo.mp4`.

| Minute | Show | Say |
|---|---|---|
| 0 to 2 | Live site | The two-minute pitch below |
| 2 to 4 | Phone: airplane mode for 10 seconds, then off | The bar says offline, then "caught up". `seq` and replay |
| 4 to 6 | A pick on the phone, the leaderboard on the laptop | Points when the over ends; one pick per over by a unique key |
| 6 to 8 | Ask "kaun jeetega?" and "will it rain?" | One answer is calculated, the other refused. The AI never makes a number |
| 8 to 14 | Code: files 1 to 10 of the guided tour | One ball from the simulator to the screen |
| 14 to 17 | The three announced questions | Draw the replay picture; use the measured numbers |
| 17 to 20 | [SCALING.md](SCALING.md), [SECURITY_REVIEW.md](SECURITY_REVIEW.md) | What is limited: one free server, about 100 active fans, no email check. Two servers and 8000 fans are local tests |

## Two-minute pitch
Krikbuzz Live is a live cricket match centre. Our own simulator bowls a ball every 2.5 seconds, for ever, so there is always a match to watch.

1. **Realtime.** Every ball is stored with a number, `seq`, and sent to every open page. A fan who loses the network comes back with the last `seq` and gets
   exactly the missed balls. We measured 0 missing and 0 repeated with 50 fans on the live link and with 4900 on a laptop.
2. **Fans take part.** They predict the runs of the next over, climb a leaderboard and chat. The database itself makes sure that nobody predicts twice or late.
3. **AI that cannot invent.** The AI understands the question and may word the answer. The numbers come from our own queries, and an answer with a number or
   name that is not in the facts is thrown away.
4. **It survives.** We cut off the AI, Redis and Postgres and killed one of two servers. The match went on or came back by itself.

## Guided tour: ten files, in this order
| | File | What to say |
|---|---|---|
| 1 | `index.ts` | Everything is created and connected here: loop, bus, hub, AI, app |
| 2 | `cricket/engine.ts` | Pure function: state in, next ball and new state out. Every cricket rule is here |
| 3 | `simulator/persist.ts` | One transaction per ball: lock, engine, `seq + 1`, ball, snapshot |
| 4 | `simulator/loop.ts` | When to bowl; what happens when another server was faster |
| 5 | `simulator/afterBall.ts` | First send the ball, then everything slow |
| 6 | `realtime/hub.ts` | Rooms, replay, gap repair, slow clients |
| 7 | `modules/predictions/service.ts`, `settle.ts` | Late and double picks refused; points given once |
| 8 | `modules/ask/service.ts`, `queries.ts` | Question to intent to query to checked sentence |
| 9 | `ai/commentary.ts` | `problemWith`: why a line of the AI is refused |
| 10 | `apps/web/src/lib/matchSocket.ts` | The browser's half: apply a ball only if it is `lastSeq + 1` |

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
Sending, not bowling. One ball is one transaction, however many fans there are, but one process must write it to every socket.
- Measured on a laptop: 4900 fans on one process got each ball within 69 ms, about 13 µs per fan. By calculation 100,000 fans need about 1.3 s, more
  than our one second, and the free server is much slower than the laptop.
- On a small server the requests of the page give way before that: with 0.1 processor 100 active fans passed and 200 did not, while the balls were
  still on time ([SCALING.md](SCALING.md)). All fans load the scorecard after an over, so one read is shared by all (`lib/sharedAnswer.ts`).
- Then: a mass reconnect. If everybody loses the network together, everybody replays from Postgres together. The browsers wait a random time
  (`retryDelay`), and that only spreads the load.
- Fix, in this order: about 20 to 25 servers behind a load balancer (Redis gives each server one copy of a ball, `realtime/bus.ts`), then the last few
  hundred balls in memory for replays, then the simulator in a process of its own.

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
- **Which question is refused?** Everything outside the list: weather, real players, other matches, what a player will do next.
  "Who will win?" gets "Nobody can know" plus the calculated chance.

## Chance to win
- **Where does the percentage come from? An AI?** No. The simulator bowls with fixed odds per phase (`cricket/outcome.ts`). `outcomesOf` lists
  everything one ball can do with its chance, and `cricket/winChance.ts` follows those odds to every possible end of the match.
- **How does it go through all possible matches?** It does not. It starts at the end: no ball left means won, lost or tied. With one ball left the
  chance is the average over all results of that ball, each looked up in the table for no ball left. So every state is calculated once: 121 balls x 11
  wickets x 301 runs. This is called dynamic programming.
- **Why two tables?** In a chase only the runs still needed count. In the first innings there is no target yet: when that innings ends, the
  chance is 1 minus the chance of a chase that starts with all 120 balls.
- **How do you know it is right?** A test plays 600 whole games and compares: sides that are given 70 to 90 % must win about that often. A longer run
  is in QUALITY.md. Other tests check the certain cases, such as target reached or one run short.
- **What does it not know?** Who bowls the next overs (it takes an average bowler) and whether the next ball is a free hit. And it is right for our
  simulated league only: a real league would need odds measured from its own balls.
- **What does it cost the server?** One lookup per ball, sent inside the ball itself. `/swing` is read from the database once per ball at most and shared by
  all fans (`sharedAnswer`). The browser adds the live balls to the line by itself. `lib/swing.ts`
- **What is a turning point?** The ball after which the chance moved most, at least 5 points. `turningPoints`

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
- **Why does the voice code have its own timer?** Phones do not follow the standard closely: some never mark a sentence as final, some mark every word
  as final, some never say that they stopped. So `useVoice` (`apps/web/src/lib/voice.ts`) sends the question once, when listening ends, and two seconds
  without a new word end it. If nothing was heard or the phone stopped the microphone, the fan reads why and what to do instead.
- **What does `joinPieces` do?** Some Android phones send the whole sentence again with every piece: "who", "who is", "who is the". Simply joined that gives
  "whowho iswho is the". A piece that begins with everything heard so far replaces it (`apps/web/src/lib/transcript.ts`).
- **Why does "Read answers aloud" speak when it is switched on?** An iPhone lets a page speak only after it has spoken once during a tap. The answer comes
  seconds after the tap, so we speak one sentence at the switch.
- **Why does `/balls` stream?** The contract says every ball after `seq`. Two days of balls are about 40 MB, so the answer is read and sent 1000
  balls at a time, and the server never holds more than that per request.

## Hardening (Phase 11)
- **What if Postgres is down?** No new balls, because a ball that is not stored must not be shown. Requests get 503, `/api/health` still answers, the page
  keeps the last score. In our drill the next ball came 1.7 s after the database was back, without a gap in `seq`.
- **What if Redis is down?** One server notices nothing. Limits are then counted per server, and `hub.catchUp` reads missed balls from the database.
- **How do you know the real address of a client?** On Render the header reads "client, Cloudflare, Render". We count from the right, because
  anything a client writes itself is further left. `app.ts`, `clientIp` in `realtime/upgrade.ts`
- **Why 300 sockets per address and not 20?** A college or a load test with 50 fans sits behind one address.
- **How did you fix the library warnings without a new Prisma version?** `overrides` in `package.json` replaces two libraries inside the Prisma command
  line tool. The tests run the migrations with it.
- **What would you do with one more week?** Balls in memory for replays, the simulator as its own process, a phone test for push, email verification.

## Pipeline and capacity
- **What happens to a push?** GitHub runs four jobs: tests, a search for secrets and unsafe libraries, a code scan, and the running app with contract, browser, load and
  attack tests. Render deploys only when all are green (`autoDeployTrigger: checksPass`).
- **How does the shared scorecard never show an old score?** `sharedAnswer` first asks for the number of the last ball. A new ball changes that number, so the
  stored text no longer fits and is read again. Only requests that arrive while this small query runs share its result.
- **Why no cache with a time, such as one second?** It would show an old score for up to a second, just after a wicket, when everybody looks.

## Lines to understand
**1. The next `seq`** (`simulator/persist.ts`, `bowl`)
```ts
const { lastSeq: seq } = await tx.match.update({ where: { id: matchId }, data: { lastSeq: { increment: 1 } }, select: { lastSeq: true } });
```
The database adds 1 and returns the result in one step. We never read, add and write back, so two servers cannot get the same number. If the
transaction fails, the 1 is taken back too, so there is no hole.

**2. Only one server bowls** (`simulator/persist.ts`, `recordIfDue`)
```ts
await lockMatch(tx, matchId, 'exclusive');
const last = await lastBallAt(matchId, tx);
return last !== null && Date.now() - last < minGapMs ? null : bowl(tx, matchId);
```
The second server waits at the first line until the first one has committed. Then it sees a ball that is only milliseconds old and returns `null`.
Without the lock both could look at the same moment and both would bowl.

**3. The end of a replay** (`realtime/hub.ts`, `replay`)
```ts
const pending = client.buffer.filter((b) => b.seq > client.lastSent).sort((a, b) => a.seq - b.seq);
const gap = pending.some((b, i) => b.seq !== client.lastSent + 1 + i);
```
`filter` removes balls that the replay already sent. `gap` is true when the waiting balls do not continue exactly after the last sent one; then we read the
database again. After that the flush has no `await`, so no new ball can come in between "send the buffer" and "live".

**4. The lock for predictions** (`lib/matchLock.ts`)
```ts
SELECT pg_advisory_xact_lock_shared(hashtext(matchId))   -- a fan who predicts
SELECT pg_advisory_xact_lock(hashtext(matchId))          -- the simulator
```
Many fans can hold the shared lock together. The simulator needs it alone. So a pick is stored completely before the ball or checked completely after it. The
lock goes away by itself at the end of the transaction, also after a crash.

**5. Points only once** (`modules/predictions/settle.ts`)
```ts
updateManyAndReturn({ where: { ...pending, bucket }, data: { status: 'SCORED', actualRuns, points, scoredAt } })
```
`pending` contains `status: 'PENDING'`. The first run changes the status, so a second run finds no rows. That is why it is safe to run it again after a crash.

**6. Taking a job** (`ai/worker.ts`, `claimJobs`)
`FOR UPDATE SKIP LOCKED` locks the chosen rows and jumps over rows that another worker has locked. The surrounding `UPDATE` marks them as `RUNNING` in the same
statement. A job that stays `RUNNING` for 30 seconds belongs to a dead worker and may be taken again.

**7. Refusing a line of the AI** (`ai/commentary.ts`, `problemWith`)
```ts
const newWord = words.find((w) => !known.has(w) && !VOCABULARY.has(w));
```
Every word must be a word of the facts (the names) or of our list of harmless words. After that `claims` checks words like "six" or "caught" against the ball.

**8. The limiter in Redis** (`lib/slidingWindow.ts`)
Remove the times that are older than the window, count the rest, and add the new one only if there is room. It is one Lua script, so Redis runs it as one step.

## Known limits, said openly
- The free host runs one server. Two servers were shown locally only.
- With 100 AI requests a day per model most commentary comes from the template. It is correct, but plainer.
- During an AI outage a clever insult without a bad word can pass the chat filter.
- The login token is in `localStorage`; an email address is not verified.
- Push was received in Chrome on a Mac, not tried on a phone.

## Quiz
Answer aloud, then look it up above.
1. What is `seq`, and who gives it out?
2. Why does the hub join the room before it reads the database?
3. Two servers want to bowl at the same moment. What happens?
4. A fan predicts while the first ball of that over is stored. What are the two possible orders?
5. The server crashes after the ball is stored and before the points are given. What now?
6. How can the AI answer "Who is the top scorer?" without seeing the database?
7. The AI writes "smashes it for 6 over long-on" about a real six. Why is the line refused?
8. Why a sliding window for chat?
9. The app opens without internet. Where does the page come from, and where does the score come from?
10. What breaks first at 100,000 fans, and which measured number do you base it on?
