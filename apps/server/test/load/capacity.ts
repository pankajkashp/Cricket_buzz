/**
 * How many fans can one server hold at the same time? Unlike ws-load.ts, every fan here does what the web app does:
 * loads the scorecard, the last balls, the overs and the commentary, opens the socket, and loads the scorecard again
 * after an over, a wicket, an extra or a new innings (useMatchFeed.ts). One fan in four has the charts open. Some fans
 * are logged in: they predict during every over, load their result and rank after it, and chat.
 *
 *   npx tsx test/load/capacity.ts --steps 100,500,1000 [--hold 25] [--fans-with-login 20] [--url http://localhost:4000] [--pid 123]
 *
 * NEVER point it at the live site: it creates accounts and looks for the point where the server breaks.
 * A step passes when no ball is missing or repeated, 99 % of the balls arrive within 1 s, 95 % of the requests are
 * answered within 1 s, and no request or socket fails. The first step that does not pass ends the test.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import http from 'node:http';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    steps: { type: 'string', default: '100,500,1000' },
    hold: { type: 'string', default: '25' }, // seconds of measuring per step
    'fans-with-login': { type: 'string', default: '20' },
    'joins-per-second': { type: 'string', default: '100' },
    'must-hold': { type: 'string', default: '0' }, // the pipeline fails when fewer fans pass
    pid: { type: 'string' }, // of the server, to show its memory and processor time
  },
});
const base = new URL(values.url);
if (!['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('This test is for a server on this machine only');

type Fan = { ip: string; token?: string; seqs: number[]; since: number; ws?: WebSocket; live: boolean; charts: boolean; open?: { innings: number; over: number }; resync?: NodeJS.Timeout };
type Message = { type: string; seq: number; ts: string; batRuns: number; extra: unknown; wicket: unknown; events: { overEnd: boolean; inningsEnd: boolean } };

// The host's proxy talks to our server over a pool of connections too, not over one per fan.
const agent = new http.Agent({ keepAlive: true, maxSockets: 100 });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let measuring = false;
let waiting = 0; // requests without an answer yet
let ballMs: number[] = [];
let requestMs: number[] = [];
let failures = new Map<string, number>();
const failed = (what: string) => failures.set(what, (failures.get(what) ?? 0) + 1);

function call(fan: Fan, path: string, body?: unknown): Promise<{ status: number; json: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const started = Date.now();
  waiting += 1;
  return new Promise((resolve) => {
    const done = (status: number, text: string) => {
      waiting -= 1;
      if (measuring) requestMs.push(Date.now() - started);
      resolve({ status, json: status < 500 && text ? JSON.parse(text) : null });
    };
    const req = http.request(
      new URL(`/api${path}`, base),
      {
        agent,
        method: body ? 'POST' : 'GET',
        timeout: 10_000,
        // The two proxies of the live host, so that every fan has an address of their own.
        headers: { 'x-forwarded-for': `${fan.ip}, 10.0.0.2, 10.0.0.1`, 'content-type': 'application/json', ...(fan.token && { authorization: `Bearer ${fan.token}` }) },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          if (res.statusCode! >= 500 || res.statusCode === 429) failed(`${path.split('?')[0]} ${res.statusCode}`);
          done(res.statusCode!, text);
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('no answer in 10 s')));
    req.on('error', (err) => (failed(`${path.split('?')[0]} ${err.message || (err as NodeJS.ErrnoException).code}`), done(599, '')));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

async function join(fan: Fan): Promise<void> {
  const state = await call(fan, '/matches/demo/state');
  if (state.status !== 200) return;
  fan.since = state.json.lastSeq;
  await Promise.all([call(fan, `/matches/demo/balls?since=${Math.max(0, fan.since - 130)}`), call(fan, '/matches/demo/overs')]);
  const query = new URLSearchParams({ matchId: 'demo', since: String(fan.since), ...(fan.token && { token: fan.token }) });
  const ws = new WebSocket(`ws://${base.host}/ws?${query}`, { headers: { 'x-forwarded-for': `${fan.ip}, 10.0.0.2, 10.0.0.1` } });
  fan.ws = ws;
  ws.on('message', (raw) => onMessage(fan, raw.toString()));
  ws.on('error', (err) => failed(`socket ${err.message}`));
  ws.on('close', () => !stopping && failed('socket closed'));
}

function onMessage(fan: Fan, raw: string): void {
  const now = Date.now();
  const msg = JSON.parse(raw) as Message;
  if (msg.type === 'replay_complete') {
    fan.live = true;
    void call(fan, `/matches/demo/commentary?since=${Math.max(0, fan.since - 130)}`);
  }
  if (msg.type === 'prediction_scored') {
    setTimeout(() => {
      void call(fan, '/matches/demo/predictions/me?scope=all');
      void call(fan, '/matches/demo/leaderboard');
    }, Math.random() * 1000);
  }
  if (msg.type !== 'ball') return;
  fan.seqs.push(msg.seq);
  if (measuring && fan.live) ballMs.push(now - Date.parse(msg.ts));
  const { overEnd, inningsEnd } = msg.events;
  if (overEnd || inningsEnd || msg.extra || msg.wicket) {
    clearTimeout(fan.resync);
    fan.resync = setTimeout(() => void call(fan, '/matches/demo/state').then(({ json }) => (fan.open = json?.game?.predictionWindow)), 100 + Math.random() * 500);
  }
  if ((overEnd || inningsEnd) && fan.charts) void call(fan, '/matches/demo/overs');
  if (overEnd && fan.token) setTimeout(() => void predict(fan), 1000 + Math.random() * 10_000);
}

/** A closed window (409) is a normal answer: the next over may start at any moment. */
async function predict(fan: Fan): Promise<void> {
  if (fan.open) await call(fan, '/matches/demo/predictions', { innings: fan.open.innings, over: fan.open.over, bucket: '6-10' });
}

const percentile = (list: number[], p: number) => list.sort((a, b) => a - b)[Math.max(0, Math.ceil(list.length * p) - 1)] ?? NaN;

/** Memory in MB and processor seconds used so far. */
function serverUse(): { mb: number; cpu: number } | null {
  if (!values.pid) return null;
  const [rss, time] = execFileSync('ps', ['-o', 'rss=,time=', '-p', values.pid]).toString().trim().split(/\s+/);
  return { mb: Math.round(Number(rss) / 1024), cpu: time!.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) };
}

let stopping = false;
const fans: Fan[] = [];

async function main() {
  const lines = ['| Fans | Balls to fans | Ball, p50 / p99 / max | Requests | Request, p50 / p95 / max | Missing or repeated | Errors | Server memory, CPU | Result |', '|---|---|---|---|---|---|---|---|---|'];
  const withLogin = Number(values['fans-with-login']);
  let passed = 0;
  for (const target of values.steps.split(',').map(Number)) {
    failures = new Map();
    while (fans.length < target) {
      const i = fans.length;
      const fan: Fan = { ip: `10.${1 + (i >> 16)}.${(i >> 8) & 255}.${i & 255}`, seqs: [], since: 0, live: false, charts: i % 4 === 0 };
      fans.push(fan);
      if (i < withLogin) {
        const email = `load-${Date.now()}-${i}@example.com`;
        fan.token = (await call(fan, '/auth/signup', { email, password: `load-test-${Date.now()}`, name: `Load Fan ${i}` })).json?.token;
      }
      void join(fan);
      await wait(1000 / Number(values['joins-per-second']));
    }
    // Everybody has arrived and has their page: only then the normal match is measured.
    for (let i = 0; i < 120 && (waiting > 0 || fans.some((f) => !f.live)); i += 1) await wait(500);
    const arrivalErrors = [...failures];

    ballMs = [];
    requestMs = [];
    const before = serverUse();
    measuring = true;
    // One chat message per second in all, each from another fan: every message goes to every fan.
    const chat = setInterval(() => {
      const fan = fans[Math.floor(Math.random() * Math.min(withLogin, fans.length))];
      if (fan?.token) void call(fan, '/matches/demo/chat', { text: `What a shot, over number ${Math.floor(Math.random() * 1000)}` });
    }, 1000);
    await wait(Number(values.hold) * 1000);
    clearInterval(chat);
    measuring = false;
    const after = serverUse();
    await wait(1500); // the last ball reaches everyone

    const lastSeq = Math.max(...fans.map((f) => f.seqs.at(-1) ?? 0)) - 1; // a newer ball may still be on its way
    let wrong = 0;
    for (const f of fans) {
      const got = f.seqs.filter((seq) => seq <= lastSeq);
      wrong += Math.abs(lastSeq - f.since - got.length) + got.filter((seq, i) => seq !== f.since + 1 + i).length;
    }
    const errors = [...failures.values()].reduce((a, b) => a + b, 0);
    const ok = wrong === 0 && errors === 0 && percentile(ballMs, 0.99) < 1000 && percentile(requestMs, 0.95) < 1000;
    const use = before && after ? `${after.mb} MB, ${Math.round((100 * (after.cpu - before.cpu)) / Number(values.hold))} %` : '';
    const three = (list: number[], p: number) => `${percentile(list, 0.5)} / ${percentile(list, p)} / ${percentile(list, 1)} ms`;
    lines.push(`| ${target} | ${ballMs.length} | ${three(ballMs, 0.99)} | ${requestMs.length} | ${three(requestMs, 0.95)} | ${wrong} | ${errors} | ${use} | ${ok ? 'pass' : 'too much'} |`);
    console.log(lines.at(-1), errors ? [...failures].slice(0, 5) : '');
    // Also as a note on the page of the run, which can be read without logging in.
    if (process.env.GITHUB_ACTIONS) console.log(`::notice title=${target} fans::${lines.at(-1)} arriving: ${JSON.stringify(arrivalErrors.slice(0, 4))} all: ${JSON.stringify([...failures].slice(0, 4))}`);
    if (!ok) break;
    passed = target;
  }
  stopping = true;
  for (const f of fans) f.ws?.terminate();
  const report = `${lines.join('\n')}\n\nHighest step that passed: **${passed} fans at the same time**.\n`;
  console.log(`\n${report}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Fans on one server\n${report}`);
  process.exit(passed >= Number(values['must-hold']) ? 0 : 1);
}

void main();
