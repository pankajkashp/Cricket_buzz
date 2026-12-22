import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { signToken } from '../../src/modules/auth/token';
import { LocalBus, RedisBus } from '../../src/realtime/bus';
import { recordDelivery } from '../../src/simulator/persist';
import { startServer } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';
import { TestClient, range, until, upgradeStatus } from '../helpers/wsClient';

let server: Awaited<ReturnType<typeof startServer>>;

async function stepN(n: number) {
  for (let i = 0; i < n; i += 1) await server.simulator.step();
}

beforeEach(async () => {
  await resetDb();
  await seedDemo();
  server = await startServer();
});

afterEach(async () => {
  await server.close();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('replay then live', () => {
  it('since=0 after 20 balls: 1..20 in order, replay_complete, then live balls', async () => {
    await stepN(20);
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    expect(client.messages.slice(0, 20).map((m) => m.seq)).toEqual(range(1, 20));
    expect(client.messages[20]).toEqual({ type: 'replay_complete', lastSeq: 20 });

    await stepN(3);
    await until(() => client.seqs.length === 23);
    expect(client.seqs).toEqual(range(1, 23));
  });

  it('without since the client gets live balls only', async () => {
    await stepN(5);
    const client = new TestClient(`${server.wsUrl}?matchId=demo`);
    await until(() => client.has('replay_complete'));
    await stepN(1);
    await until(() => client.seqs.length === 1);
    expect(client.seqs).toEqual([6]);
  });

  it('a ball looks the same over WS and GET /balls', async () => {
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    await stepN(1);
    await until(() => client.seqs.length === 1);
    const rest = await request(server.app).get('/api/matches/demo/balls?since=0');
    expect(client.messages.find((m) => m.type === 'ball')).toEqual(rest.body.balls[0]);
  });

  it('RACE: balls published during a multi-page replay arrive exactly once, in order', async () => {
    for (let i = 0; i < 1100; i += 1) await recordDelivery('demo'); // 3 replay pages
    let stepping = true;
    const producer = (async () => {
      while (stepping) await server.simulator.step();
    })();
    // Clients join at different moments, all while balls are being produced as fast as possible.
    const clients: TestClient[] = [];
    for (let i = 0; i < 10; i += 1) {
      clients.push(new TestClient(`${server.wsUrl}?matchId=demo&since=0`));
      await new Promise((r) => setTimeout(r, 20));
    }
    await until(() => clients.every((c) => c.has('replay_complete')), 30_000);
    await new Promise((r) => setTimeout(r, 200));
    stepping = false;
    await producer;

    const { lastSeq } = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(lastSeq).toBeGreaterThan(1105); // balls really were produced meanwhile
    await until(() => clients.every((c) => c.seqs.at(-1) === lastSeq));
    for (const c of clients) expect(c.seqs).toEqual(range(1, lastSeq));
  }, 90_000);

  it('reconnect with since=K returns exactly the missed balls, then live', async () => {
    const first = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await stepN(4);
    await until(() => first.seqs.length === 4);
    await first.close();

    await stepN(5);
    const second = new TestClient(`${server.wsUrl}?matchId=demo&since=4`);
    await until(() => second.has('replay_complete'));
    expect(second.seqs).toEqual(range(5, 9));
    await stepN(1);
    await until(() => second.seqs.length === 6);
    expect(second.seqs).toEqual(range(5, 10));
  });

  it('a duplicate bus message is dropped; a missed one is repaired from the DB', async () => {
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    const one = await recordDelivery('demo');
    server.bus.publish('match:demo', one);
    server.bus.publish('match:demo', one);
    await recordDelivery('demo'); // stored but never published, like a lost Redis message
    server.bus.publish('match:demo', await recordDelivery('demo'));
    await until(() => client.seqs.length >= 3);
    expect(client.seqs).toEqual([1, 2, 3]);
  });

  it('a ball stored while the replay reads an empty page is not skipped when a later one arrives first', async () => {
    const first = vi.spyOn(prisma.ball, 'findMany').mockImplementationOnce((async () => {
      await recordDelivery('demo'); // ball 1 is stored, but this read started before it and finds nothing
      server.bus.publish('match:demo', await recordDelivery('demo')); // ball 2 arrives first
      return [];
    }) as never);
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    first.mockRestore();
    expect(client.seqs).toEqual([1, 2]);
  });

  it('balls bowled by another process reach our clients once, in order', async () => {
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    for (let i = 0; i < 3; i += 1) await recordDelivery('demo'); // stored, and nobody told this server
    await Promise.all([server.hub.catchUp('demo'), server.hub.catchUp('demo')]);
    await until(() => client.seqs.length >= 3);
    expect(client.seqs).toEqual([1, 2, 3]);
  });
});

describe('connection rules', () => {
  it.each([
    ['unknown match', '?matchId=nope&since=0', 400],
    ['missing match', '', 400],
    ['negative since', '?matchId=demo&since=-1', 400],
    ['text since', '?matchId=demo&since=abc', 400],
    ['since larger than an int column', '?matchId=demo&since=99999999999', 400],
    ['valid', '?matchId=demo&since=0', 101],
  ])('%s → %s', async (_name, query, status) => {
    expect(await upgradeStatus(server.wsUrl + query)).toBe(status);
  });

  it('only /ws accepts upgrades', async () => {
    expect(await upgradeStatus(server.wsUrl.replace('/ws', '/other?matchId=demo'))).toBe(404);
  });

  it('one address can hold only so many sockets, others are not affected, and a closed one makes room', async () => {
    const small = await startServer(undefined, undefined, 2);
    const url = `${small.wsUrl}?matchId=demo`;
    // As behind Render: "what the client wrote itself, client, Cloudflare, Render"
    const from = (ip: string) => ({ headers: { 'x-forwarded-for': `9.9.9.9, ${ip}, 172.70.0.1, 10.0.0.1` } });
    const open = [new TestClient(url, from('1.1.1.1')), new TestClient(url, from('1.1.1.1'))];
    await until(() => open.every((c) => c.has('replay_complete')));
    expect(await upgradeStatus(url, from('1.1.1.1'))).toBe(429);
    expect(await upgradeStatus(url, from('2.2.2.2'))).toBe(101);
    await open[0]!.close();
    await until(() => small.hub.clientCount === 1);
    expect(await upgradeStatus(url, from('1.1.1.1'))).toBe(101);
    await small.close();
  });

  it('checks Origin: another site 403; our own host, the allow-list and non-browsers pass', async () => {
    const url = `${server.wsUrl}?matchId=demo`;
    const ownHost = new URL(server.wsUrl).host;
    expect(await upgradeStatus(url, { origin: 'https://evil.example' })).toBe(403);
    expect(await upgradeStatus(url, { origin: 'null' })).toBe(403);
    expect(await upgradeStatus(url, { origin: `http://${ownHost}` })).toBe(101);
    expect(await upgradeStatus(url, { origin: 'http://localhost:5173' })).toBe(101);
    expect(await upgradeStatus(url)).toBe(101);
  });

  it('ignores garbage, answers ping, and keeps the feed running', async () => {
    const client = new TestClient(`${server.wsUrl}?matchId=demo&since=0`);
    await until(() => client.has('replay_complete'));
    client.ws.send('not json');
    client.ws.send('null');
    client.ws.send('{"type":"ball","seq":999}');
    client.ws.send('{"type":"ping"}');
    await until(() => client.has('pong'));
    await stepN(1);
    await until(() => client.seqs.length === 1);
    expect(client.seqs).toEqual([1]);
  });

  it('closes a client that floods (1008) or sends an oversized frame (1009)', async () => {
    const flooder = new TestClient(`${server.wsUrl}?matchId=demo`);
    const oversized = new TestClient(`${server.wsUrl}?matchId=demo`);
    await until(() => flooder.has('replay_complete') && oversized.has('replay_complete'));
    for (let i = 0; i < 60; i += 1) flooder.ws.send('{}');
    oversized.ws.send('x'.repeat(5000));
    await until(() => flooder.closeCode !== null && oversized.closeCode !== null);
    expect([flooder.closeCode, oversized.closeCode]).toEqual([1008, 1009]);
  });

  it('terminates a client that stops answering heartbeats', async () => {
    const quick = await startServer(new LocalBus(), 50);
    const dead = new TestClient(`${quick.wsUrl}?matchId=demo`, { autoPong: false });
    const healthy = new TestClient(`${quick.wsUrl}?matchId=demo`);
    await until(() => dead.closeCode !== null);
    expect(healthy.closeCode).toBeNull();
    await quick.close();
  });

  it('personal events reach only the user whose token was used; a bad token still gets the feed', async () => {
    const user = await createUser({ email: 'fan@example.com', password: 'strong-pass-1' });
    const token = signToken({ sub: user.id, role: 'FAN' });
    const mine = new TestClient(`${server.wsUrl}?matchId=demo&token=${token}`);
    const other = new TestClient(`${server.wsUrl}?matchId=demo&token=bad`);
    await until(() => mine.has('replay_complete') && other.has('replay_complete'));
    server.bus.publish(`user:${user.id}`, { type: 'prediction_scored', points: 10 });
    server.bus.publish('match:demo', { type: 'leaderboard' });
    await until(() => mine.has('leaderboard') && other.has('leaderboard'));
    expect(mine.has('prediction_scored')).toBe(true);
    expect(other.has('prediction_scored')).toBe(false);
  });
});

describe('GET /api/metrics', () => {
  it('is admin only and counts connections', async () => {
    const admin = await createUser({ email: 'admin@example.com', password: 'strong-pass-1', role: 'ADMIN' });
    const fan = await createUser({ email: 'fan@example.com', password: 'strong-pass-1' });
    const client = new TestClient(`${server.wsUrl}?matchId=demo`);
    await until(() => client.has('replay_complete'));
    const get = (user: typeof admin) =>
      request(server.app).get('/api/metrics').set('Authorization', `Bearer ${signToken({ sub: user.id, role: user.role })}`);
    expect((await request(server.app).get('/api/metrics')).status).toBe(401);
    expect((await get(fan)).status).toBe(403);
    expect((await get(admin)).body).toMatchObject({ connections: { demo: 1 }, slowClientDrops: 0 });
  });
});

describe('redis bus', () => {
  const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379';

  it('delivers once locally and once to another instance', async () => {
    const a = new RedisBus(REDIS_URL);
    const b = new RedisBus(REDIS_URL);
    const got: string[] = [];
    a.subscribe('match:bus-test', () => got.push('a'));
    b.subscribe('match:bus-test', () => got.push('b'));
    await new Promise((r) => setTimeout(r, 300)); // both connections ready
    a.publish('match:bus-test', { type: 'chat' });
    await until(() => got.includes('b'));
    await new Promise((r) => setTimeout(r, 100));
    expect(got).toEqual(['a', 'b']);
    await Promise.all([a.close(), b.close()]);
  });

  it('keeps delivering locally when Redis is unreachable', async () => {
    const bus = new RedisBus('redis://127.0.0.1:1');
    const got: string[] = [];
    bus.subscribe('match:demo', (m) => got.push(m.type));
    bus.publish('match:demo', { type: 'ball' });
    expect(got).toEqual(['ball']);
    await bus.close();
  });
});
