# Architecture

One Node process serves everything: REST API, WebSocket hub, match simulator, background work and the built web app.
The same process can run several times; Postgres and Redis hold everything that the copies share.

```mermaid
flowchart LR
  fan[Fan's browser] -- REST --> api[Express API]
  fan <-- WebSocket --> hub[Hub]
  sim[Simulator loop] -- "1 transaction per ball" --> pg[(Postgres)]
  sim -- after the commit --> bus{Bus}
  bus --> hub
  bus <-. optional .-> redis[(Redis pub/sub)]
  api --> pg
  worker[Commentary worker] --> pg
  worker --> ai[Groq, then Gemini]
  api --> ai
  sim -- wicket --> push[Web Push services]
```

## What happens for one ball
1. `simulator/loop.ts` wakes up every 2.5 s, planned from the last **stored** ball.
2. `simulator/persist.ts` opens a transaction: lock the match, load the game snapshot, ask the engine for the next ball, add 1 to `seq`,
   insert the ball, save the innings and the new snapshot, add an AI job. All of it is stored, or nothing.
3. After the commit the ball goes to the bus and from there to every socket (`realtime/hub.ts`).
4. In the background, never before step 3 (`simulator/afterBall.ts`): score predictions, new leaderboard, wicket alerts, innings summary, commentary,
   deleting old balls.

## Reconnect without a gap
`realtime/hub.ts`, `addClient` and `replay`. The browser side is `apps/web/src/lib/matchSocket.ts`.

```mermaid
sequenceDiagram
  participant C as Browser
  participant H as Hub
  participant D as Postgres
  participant S as Simulator
  C->>H: connect with since=41
  H->>H: join the room, buffer live balls
  H->>D: balls with seq > 41
  S->>H: ball 45 (goes to the buffer)
  D-->>H: 42, 43, 44
  H-->>C: 42, 43, 44
  H-->>C: 45 from the buffer
  H-->>C: replay_complete, live from here
```
Joining before reading means nothing is lost. `lastSent` means nothing is sent twice. A gap in `seq` is read again from the database.

## Several servers
There is no leader. Every server runs the loop and tries to bowl. `recordIfDue` takes a Postgres advisory lock per match and looks at the age of the
last ball: the first server bowls, the others see a young ball and skip. A server that skipped also checks that its fans have the ball
(`hub.catchUp`), so a lost Redis message is repaired. If a server dies, another one bowls the next ball on time.

## The AI only gets facts
```mermaid
flowchart LR
  q[Question] --> c["AI picks an intent from a fixed list"]
  c --> f["Our query on our data gives the facts"]
  f --> t["Our own sentence"]
  t --> w["AI may reword it"]
  w --> v{"Every number and name in the facts?"}
  v -- yes --> a[Answer]
  v -- no --> t2["Our own sentence is the answer"]
```
The chance to win (`cricket/winChance.ts`) uses no AI at all. It takes the odds the simulator bowls with, starts at the last ball and works back
to the first, and keeps every answer in two tables. They are built once at the start (about 70 ms on a laptop); after that a ball costs one lookup.

Commentary (`ai/commentary.ts`) and the innings summary (`modules/summary/`) follow the same rule: facts in, checked text out, template if the check fails.

## Data model
```mermaid
erDiagram
  Match ||--o{ Game : "plays, one after the other"
  Game ||--|{ Innings : "has 1 or 2"
  Innings ||--o{ Ball : "contains"
  Ball ||--o| Commentary : "is described by"
  Innings ||--o| InningsSummary : "ends with"
  User ||--o{ Prediction : "makes"
  Game ||--o{ Prediction : "is predicted in"
  User ||--o{ ChatMessage : "writes"
  Match ||--o{ ChatMessage : "has"
```
- `Match` is the endless demo match and holds `lastSeq`. Each loop of it is a new `Game`, and `seq` keeps counting across games.
- `Ball` is unique by (`matchId`, `seq`): the order is safe and "everything after seq" is one index read.
- `Prediction` is unique by (`userId`, `gameId`, `innings`, `over`): one pick per fan and over, even with two taps at once.

All tables, indexes and the reasons for them: [DATABASE.md](docs/DATABASE.md).

## Modules
| Folder in `apps/server/src` | Job |
|---|---|
| `cricket/` | Rules of the game. Pure functions: no database, no clock |
| `simulator/` | Bowls, stores and cleans up |
| `realtime/` | Bus, hub, WebSocket upgrade |
| `modules/` | One folder per feature: auth, matches, predictions, chat, ask, summary, push |
| `ai/` | Providers, commentary, the worker |
| `lib/`, `middleware/` | Database, locks, limits, errors, login checks |

## Main trade-offs
| Choice | Instead of | Price |
|---|---|---|
| Whole game snapshot stored with every ball | Rebuilding the game from all balls | The row is rewritten every 2.5 s |
| Lock in Postgres decides who bowls | Leader lock in Redis | Every server makes one small transaction per ball |
| One database read of the scorecard per ball, shared by all fans | One read per request | A small query for the last `seq` on every request |
| Replay from the database | Balls kept in memory | A mass reconnect loads Postgres |
| JWT in `localStorage` | Cookie session | An injected script could read it; the CSP allows only our own scripts |
| One free service for all | Separate web, API and workers | They share one small CPU |
