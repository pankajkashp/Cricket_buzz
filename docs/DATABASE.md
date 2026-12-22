# Database

Postgres 16. Schema: [`schema.prisma`](../apps/server/prisma/schema.prisma). Migrations run at every deploy, then the seed, which can run any number of times.

```mermaid
erDiagram
  Match ||--o{ Game : "plays"
  Game ||--|{ Innings : "has 1 or 2"
  Innings ||--o{ Ball : "contains"
  Ball ||--o| Commentary : "is described by"
  Innings ||--o| InningsSummary : "ends with"
  Team ||--o{ Player : "has"
  Team ||--o{ Game : "plays in"
  User ||--o{ Prediction : "makes"
  Game ||--o{ Prediction : "is predicted in"
  User ||--o{ ChatMessage : "writes"
  Match ||--o{ ChatMessage : "has"
  User ||--o{ PushSubscription : "has"
```
`AiJob` stands alone: it names its ball in `refId`.

| Table | Rule in the database | Why |
|---|---|---|
| `User` | unique `email` | Two signups at once: one wins, the other gets 409 |
| `Match` | `lastSeq` | The next `seq` is `lastSeq + 1`, taken in the transaction that inserts the ball |
| `Game` | unique (`matchId`, `number`); `state` as JSON | The snapshot, with the state of the random generator, lets a restart carry on |
| `Innings` | unique (`gameId`, `number`) | |
| `Ball` | unique (`matchId`, `seq`) | A repeated `seq` is impossible. The same index serves `seq > since` |
| `Ball` | index (`gameId`, `innings`, `over`) | Runs of one over, for scoring and charts |
| `Commentary` | unique (`ballId`, `lang`) | Never two lines for a ball |
| `AiJob` | unique (`kind`, `refId`), index (`status`, `runAfter`) | One job per ball; workers find open jobs quickly |
| `Prediction` | unique (`userId`, `gameId`, `innings`, `over`) | One pick per fan and over, also with two taps at once |
| `ChatMessage` | index (`matchId`, `createdAt`) | History, newest first |
| `InningsSummary` | unique `inningsId` | One summary per innings, also with two servers |
| `PushSubscription` | unique `endpoint` | One row per browser |

Balls of games that ended more than 48 hours ago are deleted (`simulator/cleanup.ts`), with their commentary and jobs. Accounts, predictions, chat and
final scores stay. Row level security is on for every table without any policy: Supabase's own public API can read nothing. Our server connects
as the owner of the tables.
