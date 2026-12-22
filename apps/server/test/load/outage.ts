/**
 * What happens when a service we depend on is gone? Starts the built server behind two small TCP proxies, with wrong AI keys,
 * and cuts first Redis and then Postgres for a few seconds. About 45 s in all.
 *
 *   npm run build && npm run outage:demo      (stop other local servers first: they would bowl too)
 */
import 'dotenv/config';
import { spawn } from 'node:child_process';
import net from 'node:net';
import WebSocket from 'ws';

const PORT = 4310;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Passes a local port on to the real service. cut() closes every connection and refuses new ones until restore(). */
function proxy(target: URL, listenPort: number) {
  const open = new Set<net.Socket>();
  let down = false;
  const server = net.createServer((client) => {
    if (down) return client.destroy();
    const upstream = net.connect(Number(target.port), target.hostname);
    for (const socket of [client, upstream]) {
      open.add(socket);
      socket.on('error', () => undefined);
      socket.on('close', () => (open.delete(socket), client.destroy(), upstream.destroy()));
    }
    client.pipe(upstream).pipe(client);
  });
  server.listen(listenPort, '127.0.0.1');
  const url = new URL(target);
  url.hostname = '127.0.0.1';
  url.port = String(listenPort);
  return {
    url: url.toString(),
    cut: () => ((down = true), open.forEach((s) => s.destroy())),
    restore: () => (down = false),
  };
}

async function status(path: string, body?: object, token?: string): Promise<string> {
  const started = Date.now();
  const res = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  }).catch((err: Error) => ({ status: err.name }));
  return `${res.status} in ${Date.now() - started} ms`;
}

async function main() {
  const postgres = proxy(new URL(process.env.DATABASE_URL!), 55432);
  const redis = proxy(new URL(process.env.REDIS_URL!), 56379);
  const env = {
    ...process.env,
    PORT: String(PORT),
    DATABASE_URL: postgres.url,
    REDIS_URL: redis.url,
    GROQ_API_KEY: 'wrong',
    GEMINI_API_KEY: 'wrong',
  };
  const server = spawn(process.execPath, ['dist/src/index.js'], { env, stdio: 'ignore' });
  let exited = false;
  server.on('exit', () => (exited = true));
  try {
    while (
      !(await fetch(`${BASE}/api/health`).then(
        (r) => r.ok,
        () => false,
      ))
    )
      await wait(100);
    const arrivals: { seq: number; at: number }[] = [];
    let lines = 0;
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws?matchId=demo`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; seq: number };
      if (msg.type === 'ball') arrivals.push({ seq: msg.seq, at: Date.now() });
      if (msg.type === 'commentary') lines += 1;
    });
    const account = { email: `outage-${Date.now()}@example.test`, password: 'local-test-1', name: 'Outage Test' };
    const signup = await fetch(`${BASE}/api/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(account),
    });
    const { token } = (await signup.json()) as { token: string };
    const report = async (title: string) => {
      const before = arrivals.length;
      console.log(`\n${title}`);
      console.log('  health', await status('/api/health'), '| scorecard', await status('/api/matches/demo/state'));
      console.log('  ask   ', await status('/api/matches/demo/ask', { question: 'Who is the top scorer?' }));
      console.log('  chat  ', await status('/api/matches/demo/chat', { text: 'Good over from the bowler' }, token));
      await wait(8000);
      console.log(`  balls that reached the fan: ${arrivals.length - before}, server ${exited ? 'CRASHED' : 'still runs'}`);
    };

    await report('AI down (wrong keys)');
    console.log(`  commentary lines: ${lines}`);
    redis.cut();
    await report('Redis down');
    redis.restore();
    postgres.cut();
    await report('Postgres down');
    postgres.restore();
    const back = Date.now();
    const known = arrivals.length;
    while (arrivals.length === known && Date.now() - back < 20_000) await wait(20);
    console.log(`\nPostgres back: next ball after ${Date.now() - back} ms`);
    await report('All back (AI still down)');
    const gapless = arrivals.every((a, i) => i === 0 || a.seq === arrivals[i - 1]!.seq + 1);
    console.log(`\nseq without a gap or a repeat over the whole run: ${gapless}`);
    process.exitCode = gapless && !exited ? 0 : 1;
  } finally {
    server.kill('SIGKILL');
  }
}

main().then(() => process.exit());
