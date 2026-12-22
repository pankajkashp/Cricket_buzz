/**
 * Two real server processes, one database, one Redis, 50 fans. After 15 s one server is killed without a warning (SIGKILL);
 * its fans reconnect to the other one with their last seq, as the web app does. About 40 s in all.
 *
 *   npm run build && npm run scale:demo        (needs DATABASE_URL and REDIS_URL in apps/server/.env)
 *
 * Exit code 1 if a fan missed or repeated a ball, or if two balls were more than 3 s apart.
 */
import 'dotenv/config';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORTS = [4301, 4302] as const;
const FANS_PER_SERVER = 25;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Fan = { seqs: number[]; last: number };
const firstSeen = new Map<number, number>(); // seq → when the first fan got it
const spread: number[] = []; // how much later the other fans got the same ball

function connect(fan: Fan, port: number): void {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${fan.last}`);
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString()) as { type: string; seq: number };
    if (msg.type !== 'ball') return;
    const now = Date.now();
    if (!firstSeen.has(msg.seq)) firstSeen.set(msg.seq, now);
    spread.push(now - firstSeen.get(msg.seq)!);
    fan.seqs.push(msg.seq);
    fan.last = msg.seq;
  });
  ws.on('error', () => undefined); // the kill: 'close' follows
  ws.on('close', () => !stopping && setTimeout(() => connect(fan, PORTS[1]), 200));
}

let stopping = false;
async function main() {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL is not set: two servers need Redis to share the balls');
  const servers = PORTS.map((port) => spawn(process.execPath, ['dist/src/index.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' }));
  try {
    for (const port of PORTS) {
      while (!(await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false))) await wait(100);
    }
    const { lastSeq } = (await (await fetch(`http://127.0.0.1:${PORTS[0]}/api/matches/demo/state`)).json()) as { lastSeq: number };
    const fans = PORTS.flatMap((port) =>
      Array.from({ length: FANS_PER_SERVER }, () => {
        const fan: Fan = { seqs: [], last: lastSeq };
        connect(fan, port);
        return fan;
      }),
    );
    await wait(15_000);
    servers[0]!.kill('SIGKILL');
    console.log(`killed the server on port ${PORTS[0]} after ball ${Math.max(...firstSeen.keys())}`);
    await wait(20_000);
    stopping = true;

    const end = Math.min(...fans.map((f) => f.last));
    const wrong = fans.filter((f) => f.seqs.some((seq, i) => seq !== lastSeq + 1 + i)).length;
    const { balls } = (await (await fetch(`http://127.0.0.1:${PORTS[1]}/api/matches/demo/balls?since=${lastSeq}`)).json()) as { balls: { ts: string }[] };
    const gaps = balls.slice(1).map((b, i) => Date.parse(b.ts) - Date.parse(balls[i]!.ts));
    spread.sort((x, y) => x - y);
    console.log(`balls ${end - lastSeq}, fans ${fans.length}, fans with a missing or repeated ball: ${wrong}`);
    console.log(`time between balls: shortest ${Math.min(...gaps)} ms, longest ${Math.max(...gaps)} ms`);
    console.log(`first fan to the others: p50 ${spread[spread.length >> 1]} ms, p95 ${spread[Math.floor(spread.length * 0.95)]} ms (replays after the kill included)`);
    process.exitCode = wrong > 0 || Math.max(...gaps) > 3000 ? 1 : 0;
  } finally {
    stopping = true;
    for (const server of servers) server.kill('SIGKILL');
  }
}

main().then(() => process.exit());
