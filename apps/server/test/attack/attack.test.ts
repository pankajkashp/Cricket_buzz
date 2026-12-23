/**
 * Attacks a RUNNING production build from the outside and checks that it stays up and gives nothing away.
 *
 *   npm run test:attack -w apps/server        (TARGET_URL, default http://localhost:4000; only a server on this machine)
 *
 * It creates accounts and uses up the limits of made-up addresses, so it must never run against the live site.
 */
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { TestClient, until, upgradeStatus } from '../helpers/wsClient';

const BASE = new URL(process.env.TARGET_URL ?? 'http://127.0.0.1:4000');
if (!['localhost', '127.0.0.1'].includes(BASE.hostname)) throw new Error('Attack only a server on this machine');
const WS = `ws://${BASE.host}/ws?matchId=demo`;

/** A new client address, seen by the server as it is behind the three proxies of the host. */
const from = (ip = `198.51.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`) => ({ 'x-forwarded-for': `${ip}, 10.0.0.2, 10.0.0.1` });

async function call(path: string, options: { body?: unknown; token?: string; headers?: Record<string, string>; raw?: string } = {}) {
  const body = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const res = await fetch(new URL(path, BASE), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...from(), ...(body && { 'content-type': 'application/json' }), ...(options.token && { authorization: `Bearer ${options.token}` }), ...options.headers },
    ...(body && { body }),
  });
  return { status: res.status, headers: res.headers, text: await res.text() };
}
async function signUp(extra: object = {}) {
  const res = await call('/api/auth/signup', { body: { email: `attack-${randomUUID()}@example.com`, password: randomUUID(), name: 'Attack Test', ...extra } });
  expect(res.status).toBe(201);
  return JSON.parse(res.text) as { token: string; user: { id: string; role: string } };
}
const count = (statuses: number[], status: number) => statuses.filter((s) => s === status).length;

afterEach(async () => {
  expect((await call('/api/health')).text).toBe('{"status":"ok"}'); // after every attack the server still answers
});

describe('taking over', () => {
  it('nobody becomes admin at signup', async () => {
    const { token, user } = await signUp({ role: 'ADMIN', isAdmin: true, ['__proto__']: { role: 'ADMIN' } });
    expect(user.role).toBe('FAN');
    expect((await call('/api/matches/demo/simulate', { body: { action: 'reset' }, token })).status).toBe(403);
    expect((await call('/api/metrics', { token })).status).toBe(403);
  });

  it('a changed token is refused', async () => {
    const { token } = await signUp();
    const [head, claims, signature] = token.split('.') as [string, string, string];
    const admin = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(claims, 'base64url').toString()), role: 'ADMIN' })).toString('base64url');
    for (const bad of [`${head}.${admin}.${signature}`, `${head}.${claims}.`, 'x.y.z']) {
      expect((await call('/api/matches/demo/predictions/me', { token: bad })).status).toBe(401);
    }
  });

  it('SQL in the login does not log in', async () => {
    for (const email of ["' OR '1'='1", "admin@example.com' --", "a@example.com'; DROP TABLE \"User\"; --"]) {
      expect((await call('/api/auth/login', { body: { email, password: "' OR '1'='1" } })).status).toBe(400);
    }
  });

  it('a password cannot be guessed quickly', async () => {
    const headers = from();
    const statuses: number[] = [];
    for (let i = 0; i < 15; i += 1) statuses.push((await call('/api/auth/login', { body: { email: 'victim@example.com', password: `guess-${i}` }, headers })).status);
    expect([count(statuses, 401), count(statuses, 429)]).toEqual([10, 5]);
  });
});

describe('getting files and data', () => {
  it.each(['/.env', '/.git/config', '/package.json', '/../.env', '/..%2f..%2f.env', '/assets/..%2f..%2f..%2fserver%2f.env', '/assets/%2e%2e/%2e%2e/package.json'])('%s gives no secret', async (path) => {
    // http.get sends the path as it is; fetch would tidy up the dots
    const text = await new Promise<string>((resolve, reject) => {
      http.get({ host: BASE.hostname, port: BASE.port, path }, (res) => {
        let all = '';
        res.on('data', (chunk) => (all += chunk)).on('end', () => resolve(all));
      }).on('error', reject);
    });
    expect(text).not.toMatch(/DATABASE_URL|JWT_SECRET|\[core\]|"workspaces"|"dependencies"/);
  });

  it('another website cannot read answers or open a socket', async () => {
    const headers = { origin: 'https://evil.example' };
    expect((await call('/api/matches', { headers })).headers.get('access-control-allow-origin')).toBeNull();
    expect(await upgradeStatus(WS, { headers })).toBe(403);
  });

  it('errors do not show how the server is built', async () => {
    const answers = await Promise.all([call('/api/matches/%00/state'), call('/api/nothing'), call('/api/auth/login', { raw: '{"email":' })]);
    for (const { status, text } of answers) {
      expect(status).toBeLessThan(500);
      expect(text).not.toMatch(/node_modules|prisma|\.ts:|\.js:|stack/i);
    }
  });
});

describe('cheating with parallel requests', () => {
  it('20 predictions for the same over at once: exactly one counts', async () => {
    const { token } = await signUp();
    let statuses: number[] = [];
    // The over may start between our two requests: then all are refused, and we take the next one.
    while (count(statuses, 201) === 0) {
      const window: { innings: number; over: number } | null = JSON.parse((await call('/api/matches/demo/predictions/window')).text).window;
      if (window) {
        const pick = { innings: window.innings, over: window.over, bucket: '6-10' };
        statuses = await Promise.all(Array.from({ length: 20 }, () => call('/api/matches/demo/predictions', { body: pick, token }).then((r) => r.status)));
      }
      if (count(statuses, 201) === 0) await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    expect([count(statuses, 201), count(statuses, 409)]).toEqual([1, 19]);
  });

  it('20 chat messages at once: 5 pass', async () => {
    const { token } = await signUp();
    const statuses = await Promise.all(Array.from({ length: 20 }, (_, i) => call('/api/matches/demo/chat', { body: { text: `Good over number ${i}` }, token }).then((r) => r.status)));
    expect([count(statuses, 201), count(statuses, 429)]).toEqual([5, 15]);
  });

  it('a prediction for an over that has started is refused', async () => {
    const { token } = await signUp();
    expect((await call('/api/matches/demo/predictions', { body: { innings: 1, over: 0, bucket: '0-5' }, token })).status).toBe(409);
  });
});

describe('overloading', () => {
  it('huge, broken and deeply nested bodies are refused', async () => {
    expect((await call('/api/auth/login', { raw: `{"email":"${'a'.repeat(200_000)}"}` })).status).toBe(413);
    expect((await call('/api/auth/login', { raw: '['.repeat(9000) })).status).toBe(400);
  });

  it('a flood from one address is stopped, and other fans notice nothing', async () => {
    const flooder = from();
    const statuses: number[] = [];
    for (let i = 0; i < 20; i += 1) statuses.push(...(await Promise.all(Array.from({ length: 100 }, () => call('/api/matches/demo/state', { headers: flooder }).then((r) => r.status)))));
    expect([count(statuses, 200), count(statuses, 429)]).toEqual([1500, 500]);
    expect((await call('/api/matches/demo/state')).status).toBe(200);
  });

  it('one address gets 300 sockets, not more', async () => {
    const headers = from();
    const clients: TestClient[] = [];
    for (let i = 0; i < 300; i += 50) {
      clients.push(...Array.from({ length: 50 }, () => new TestClient(WS, { headers })));
      await until(() => clients.every((c) => c.has('replay_complete')));
    }
    expect(await upgradeStatus(WS, { headers })).toBe(429);
    expect(await upgradeStatus(WS, { headers: from() })).toBe(101);
    clients.forEach((c) => c.ws.terminate());
  });

  it('a socket that floods or sends a big message is closed', async () => {
    const flood = new TestClient(WS, { headers: from() });
    const big = new TestClient(WS, { headers: from() });
    await until(() => flood.has('replay_complete') && big.has('replay_complete'));
    for (let i = 0; i < 30; i += 1) flood.ws.send('{"type":"ping"}');
    big.ws.send('x'.repeat(10_000));
    await until(() => flood.closeCode !== null && big.closeCode !== null);
    expect([flood.closeCode, big.closeCode]).toEqual([1008, 1009]);
  });

  it('500 half-finished requests (slowloris) do not block the others, and no ball comes late', async () => {
    const slow = Array.from({ length: 500 }, () => net.connect(Number(BASE.port), BASE.hostname).on('error', () => undefined));
    slow.forEach((socket) => socket.write('GET /api/matches HTTP/1.1\r\nHost: x\r\nX-Slow: '));
    const fan = new TestClient(WS, { headers: from() });
    await until(() => fan.has('replay_complete'));
    const started = Date.now();
    expect((await call('/api/matches/demo/state')).status).toBe(200);
    expect(Date.now() - started).toBeLessThan(1000);
    const from0 = fan.seqs.length;
    await until(() => fan.seqs.length >= from0 + 3, 9000); // 3 balls in 9 s: at least one per 3 s
    slow.forEach((socket) => socket.destroy());
    await fan.close();
  });
});
