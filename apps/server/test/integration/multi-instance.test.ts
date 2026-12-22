import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { RedisBus } from '../../src/realtime/bus';
import { startServer } from '../helpers/app';
import { resetDb, seedDemo } from '../helpers/db';
import { TestClient, range, until } from '../helpers/wsClient';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});
afterAll(() => prisma.$disconnect());

it('two servers, 25 fans on each: one ball per turn, everyone gets every ball, and one server can die', async () => {
  const channel = `test-${randomUUID()}:`; // not the channel of a dev server that uses the same Redis
  const [a, b] = [await startServer(new RedisBus(REDIS_URL, channel)), await startServer(new RedisBus(REDIS_URL, channel))];
  const fans = [a, b].flatMap((server) => Array.from({ length: 25 }, () => new TestClient(`${server.wsUrl}?matchId=demo&since=0`)));
  await until(() => fans.every((f) => f.has('replay_complete')));

  await Promise.all([a.simulator.start(), b.simulator.start()]); // both loops run; the lock in the database lets one bowl
  await until(() => fans.every((f) => f.seqs.length >= 30), 20_000);
  for (const fan of fans) expect(fan.seqs.slice(0, 30)).toEqual(range(1, 30));

  await a.simulator.stop();
  await a.close(); // server A is gone; B needs no election to carry on
  const { lastSeq } = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
  const left = fans.slice(25);
  await until(() => left.every((f) => f.seqs.length >= lastSeq + 10), 20_000);
  for (const fan of left) expect(fan.seqs.slice(0, lastSeq + 10)).toEqual(range(1, lastSeq + 10));

  await b.simulator.stop();
  await b.close();
}, 60_000);
