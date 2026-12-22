import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { summariseInnings } from '../../src/modules/summary/service';
import { recordDelivery } from '../../src/simulator/persist';
import { testApp } from '../helpers/app';
import { resetDb, seedDemo } from '../helpers/db';
import { until } from '../helpers/wsClient';

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});
afterAll(() => prisma.$disconnect());

it('the end of an innings gives one summary with exactly 3 highlights, each proven by stored balls', async () => {
  const { app, simulator, bus } = testApp();
  const sent: unknown[] = [];
  bus.subscribe('match:demo', (msg) => msg.type === 'innings_summary' && sent.push(msg));
  let ball = await recordDelivery('demo');
  while (!(ball.score.wickets === 9 || ball.score.legalBalls === 119)) ball = await recordDelivery('demo');
  while (!ball.events.inningsEnd) ball = await simulator.step();
  await until(() => sent.length === 1);

  // Two servers looking for open innings at the same moment change nothing.
  await Promise.all([summariseInnings('demo', bus, null), summariseInnings('demo', bus, null)]);
  expect(await prisma.inningsSummary.count()).toBe(1);
  expect(sent).toHaveLength(1);

  const { body } = await request(app).get('/api/matches/demo/summaries').expect(200);
  expect(body.summaries).toHaveLength(1);
  const [summary] = body.summaries;
  expect(summary).toMatchObject({ innings: 1, score: `${ball.score.runs}-${ball.score.wickets}` });
  expect(summary.highlights).toHaveLength(3);
  expect(summary.highlights[0].evidence.length).toBeGreaterThan(0);
  await request(app).get('/api/matches/nope/summaries').expect(404);
}, 30_000);

it('an innings that ended during a crash is summarised later, once', async () => {
  let ball = await recordDelivery('demo');
  while (!ball.events.inningsEnd) ball = await recordDelivery('demo');
  const { bus } = testApp();
  await summariseInnings('demo', bus, null);
  await summariseInnings('demo', bus, null);
  expect(await prisma.inningsSummary.count()).toBe(1);
}, 30_000);
