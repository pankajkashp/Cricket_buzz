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

**How do you stop the AI from inventing stats?** Written with Phase 06.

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
