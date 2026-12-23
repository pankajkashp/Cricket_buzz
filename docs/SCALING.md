# How many fans at the same time?

23 Dec 2026. All of this was measured on copies of the app, not on the live site: a test that looks for the breaking point would switch the live site off.

## The answer

| Server | Fans at the same time | What gives way first |
|---|---|---|
| Limits of Render's free plan (0.1 processor, 512 MB) | **100** passed, 200 did not | the scorecard and other page requests get slow (95 % within 1048 ms); the balls still arrive within 92 ms |
| One GitHub machine without limits | **8000** passed, and the test stops there | not reached |
| MacBook M1, server and fans on the same machine | **8000** passed | at 9000 this Mac refused new connections |

The free plan was copied with the same limits on a GitHub machine. Render's own machine can be a little faster or slower.

"Fans" are not only open sockets. Each one behaves like the real page: loads the scorecard, the last 130 balls and the commentary, opens the socket, and loads
the scorecard again after an over, a wicket or an extra. One in four has the charts open. 20 are logged in: they predict every over, look up their
result and rank, and together send one chat message per second, which goes to everybody.

A step passes when all of this is true during 40 seconds:
- no ball is missing or repeated
- 99 % of the balls arrive within 1 second
- 95 % of the page requests are answered within 1 second
- no request and no socket fails

With open sockets alone the numbers are higher. The live site was measured with 50 of them: nothing missing, slowest ball 275 ms (see [QUALITY.md](QUALITY.md)).

## What the test found, and the fix

After every over all fans load the scorecard again, and each request read it from the database: 3000 fans meant 3000 times the same work in half a second.

```mermaid
xychart-beta
  title "Before (rising line) and after (flat line): 95 % of requests answered within, ms, MacBook"
  x-axis "Fans" [1000, 2000, 3000]
  y-axis "ms" 0 --> 1100
  line [247, 581, 1035]
  line [336, 112, 166]
```

| Fans (MacBook) | 95 % of requests, before | after | Processor, before | after |
|---|---|---|---|---|
| 1000 | 247 ms | 336 ms | 15 % | 7 % |
| 2000 | 581 ms | 112 ms | 58 % | 10 % |
| 3000 | 1035 ms, did not pass | 166 ms | 106 % | 12 % |
| 8000 | not reached | 439 ms | | 21 % |

1. **One read for everybody** (`apps/server/src/lib/sharedAnswer.ts`). The first request after a ball reads the scorecard, all others get the same text. A small
   query for the number of the last ball decides whether that text is still right, so nobody gets an old score.
2. **Not all in the same moment** (`apps/web/src/lib/queries.ts`). Results and ranks are loaded at a random moment within a second.

With the limits of the free plan 10 fans passed before step 2 and 25 did not. Afterwards 100 pass. The test was also made more like the real page between these two
runs (predictions spread over the over, charts open for one fan in four), so a part of that gain comes from the test and not from the app.

## All steps

Limits of the free plan (0.1 processor, 512 MB):

| Fans | Balls to fans | Ball, p50 / p99 / max | Requests | Request, p50 / p95 / max | Missing or repeated | Errors | Memory, processor | Result |
|---|---|---|---|---|---|---|---|---|
| 10 | 160 | 3 / 92 / 92 ms | 155 | 5 / 90 / 765 ms | 0 | 0 | 172 MB, 3 % | pass |
| 25 | 400 | 3 / 5 / 5 ms | 207 | 5 / 345 / 524 ms | 0 | 0 | 197 MB, 0 % | pass |
| 50 | 800 | 3 / 6 / 6 ms | 344 | 4 / 90 / 214 ms | 0 | 0 | 203 MB, 3 % | pass |
| 100 | 1600 | 3 / 94 / 94 ms | 495 | 63 / 216 / 533 ms | 0 | 0 | 201 MB, 3 % | pass |
| 200 | 3200 | 4 / 92 / 92 ms | 1065 | 95 / 1048 / 1260 ms | 0 | 2 | 205 MB, 3 % | too much |

One GitHub machine without limits:

| Fans | Balls to fans | Ball, p50 / p99 / max | Requests | Request, p50 / p95 / max | Missing or repeated | Errors | Memory, processor | Result |
|---|---|---|---|---|---|---|---|---|
| 500 | 8000 | 5 / 17 / 21 ms | 3980 | 1 / 25 / 44 ms | 0 | 0 | 198 MB, 8 % | pass |
| 1000 | 16000 | 6 / 32 / 45 ms | 4593 | 1 / 31 / 48 ms | 0 | 0 | 284 MB, 8 % | pass |
| 2000 | 32000 | 11 / 40 / 48 ms | 13643 | 1 / 51 / 116 ms | 0 | 0 | 213 MB, 13 % | pass |
| 4000 | 64000 | 19 / 79 / 88 ms | 19139 | 2 / 108 / 235 ms | 0 | 0 | 420 MB, 13 % | pass |
| 6000 | 96000 | 26 / 68 / 74 ms | 27136 | 8 / 115 / 128 ms | 0 | 0 | 210 MB, 15 % | pass |
| 8000 | 128000 | 33 / 94 / 103 ms | 44130 | 59 / 356 / 418 ms | 0 | 0 | 490 MB, 20 % | pass |

## More fans than that

1. A paid server with a whole processor: a setting in Render, no change in the code. `MAX_WS_CLIENTS` then has to go above 5000.
2. More servers with Redis between them. That works already: `npm run scale:demo -w apps/server` runs two and kills one, without a lost ball.
3. For 100,000 fans, see "What breaks first" in [WALKTHROUGH.md](WALKTHROUGH.md).

## Run it yourself

- On GitHub: **Actions → Capacity → Run workflow**. Every step appears on the page of the run. It also runs every Monday.
- On this machine, with a server running: `npx tsx test/load/capacity.ts --steps 100,500,1000` in `apps/server`. The script refuses every address except this machine.
