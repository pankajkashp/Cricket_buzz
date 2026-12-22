/**
 * WebSocket load test. It only listens: the server's own simulator produces the balls.
 *
 *   npx tsx test/load/ws-load.ts --url ws://localhost:4000/ws --match demo --clients 50 --duration 60 [--reconnect]
 *
 * Latency is measured two ways:
 * - "server": receive time minus the ball's `ts` (includes the DB commit; needs both clocks in sync)
 * - "spread": receive time minus the moment the FIRST client got the same ball (no clock issue)
 * Exit code 1 if any client missed or duplicated a ball, or any delivery took 1000 ms or more.
 */
import { parseArgs } from 'node:util';
import WebSocket from 'ws';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'ws://localhost:4000/ws' },
    match: { type: 'string', default: 'demo' },
    clients: { type: 'string', default: '50' },
    duration: { type: 'string', default: '60' }, // seconds
    reconnect: { type: 'boolean', default: false },
  },
});
const clientCount = Number(values.clients);
const durationMs = Number(values.duration) * 1000;

type Client = { seqs: number[]; ws: WebSocket | null; live: boolean; reconnects: number };
type Ball = { type: string; seq: number; ts: string; lastSeq: number };

const clients: Client[] = Array.from({ length: clientCount }, () => ({ seqs: [], ws: null, live: false, reconnects: 0 }));
const firstSeenAt = new Map<number, number>();
const serverLatency: number[] = [];
const spread: number[] = [];
let startSeq = 0;
let finished = false;

function connect(client: Client): void {
  const since = client.seqs.at(-1) ?? startSeq;
  client.live = false;
  // Locally every client looks like a fan with an address of their own (the server allows 300 sockets per address).
  // Behind Render this changes nothing: there the real address is added to the right of ours.
  const i = clients.indexOf(client);
  const headers = { 'x-forwarded-for': `10.1.${i >> 8}.${i & 255}, 10.0.0.2, 10.0.0.1` };
  const ws = new WebSocket(`${values.url}?matchId=${values.match}&since=${since}`, { headers });
  client.ws = ws;
  ws.on('message', (raw) => {
    const now = Date.now();
    const msg = JSON.parse(raw.toString()) as Ball;
    if (msg.type === 'replay_complete') client.live = true;
    if (msg.type !== 'ball') return;
    client.seqs.push(msg.seq);
    if (!client.live) return; // replayed balls are old: only live ones count for latency
    if (!firstSeenAt.has(msg.seq)) firstSeenAt.set(msg.seq, now);
    serverLatency.push(now - Date.parse(msg.ts));
    spread.push(now - firstSeenAt.get(msg.seq)!);
  });
  ws.on('error', (err) => console.error('client error:', err.message));
  ws.on('close', () => {
    if (finished) return;
    client.reconnects += 1;
    setTimeout(() => connect(client), 500 + Math.random() * 2500); // offline long enough to miss balls
  });
}

/** Asks the server which seq is the latest right now, so every client starts from the same point. */
function currentSeq(): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${values.url}?matchId=${values.match}`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as Ball;
      if (msg.type !== 'replay_complete') return;
      ws.close();
      resolve(msg.lastSeq);
    });
    ws.on('error', reject);
  });
}

function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? NaN;
  const under1s = (100 * sorted.filter((ms) => ms < 1000).length) / sorted.length;
  return { p50: at(0.5), p95: at(0.95), max: at(1), 'under 1000 ms': `${under1s.toFixed(2)}%` };
}

async function main() {
  startSeq = await currentSeq();
  clients.forEach((client, i) => setTimeout(() => connect(client), i)); // 1000 fans per second
  if (values.reconnect) {
    // Drop each client once, at a random moment in the middle of the run.
    for (const c of clients) setTimeout(() => c.ws?.terminate(), durationMs * (0.2 + Math.random() * 0.5));
  }
  await new Promise((r) => setTimeout(r, durationMs));
  const lastSeq = Math.max(...clients.map((c) => c.seqs.at(-1) ?? startSeq));
  await new Promise((r) => setTimeout(r, 1000)); // let the last ball reach everyone
  finished = true;
  clients.forEach((c) => c.ws?.close());

  let missing = 0;
  let duplicates = 0;
  let outOfOrder = 0;
  for (const { seqs } of clients) {
    const unique = new Set(seqs);
    duplicates += seqs.length - unique.size;
    for (let seq = startSeq + 1; seq <= lastSeq; seq += 1) if (!unique.has(seq)) missing += 1;
    outOfOrder += seqs.filter((seq, i) => i > 0 && seq <= seqs[i - 1]!).length;
  }
  const server = stats(serverLatency);
  console.log({
    clients: clientCount,
    seconds: durationMs / 1000,
    ballsPerClient: lastSeq - startSeq,
    liveDeliveries: serverLatency.length,
    reconnects: clients.reduce((sum, c) => sum + c.reconnects, 0),
    missing,
    duplicates,
    outOfOrder,
    serverLatencyMs: server,
    spreadMs: stats(spread),
  });
  const ok = lastSeq > startSeq && missing === 0 && duplicates === 0 && outOfOrder === 0 && server.max < 1000;
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
