import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { deleteOldBalls } from '../../src/simulator/cleanup';
import { recordDelivery } from '../../src/simulator/persist';
import { testApp } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function playGame() {
  let ball = await recordDelivery('demo');
  while (!ball.events.gameEnd) ball = await recordDelivery('demo');
  return ball;
}

it('deletes only balls of games older than the limit; accounts, predictions, scores and seq stay', async () => {
  const oldGame = await playGame();
  const recentGame = await playGame();
  const live = await recordDelivery('demo'); // game 3 is in progress
  const threeDaysAgo = new Date(Date.now() - 72 * 60 * 60 * 1000);
  await prisma.game.update({ where: { id: oldGame.gameId }, data: { endedAt: threeDaysAgo } });

  const user = await createUser({ email: 'fan@example.com', password: 'strong-pass-1' });
  await prisma.prediction.create({
    data: { userId: user.id, matchId: 'demo', gameId: oldGame.gameId, innings: 1, over: 3, bucket: 'B6_10', status: 'SCORED', points: 10 },
  });
  const oldBall = await prisma.ball.findFirstOrThrow({ where: { gameId: oldGame.gameId } });
  await prisma.commentary.create({ data: { ballId: oldBall.id, matchId: 'demo', seq: oldBall.seq, text: 'x', source: 'FALLBACK' } });

  expect(await deleteOldBalls('demo', 48)).toBe(oldGame.seq);

  expect(await prisma.ball.count({ where: { gameId: oldGame.gameId } })).toBe(0);
  expect(await prisma.commentary.count()).toBe(0);
  expect(await prisma.ball.count({ where: { gameId: recentGame.gameId } })).toBe(recentGame.seq - oldGame.seq);
  expect(await prisma.aiJob.count()).toBe(live.seq - oldGame.seq); // jobs of the kept balls only
  expect(await prisma.user.count()).toBe(1);
  expect(await prisma.prediction.findFirstOrThrow()).toMatchObject({ points: 10, status: 'SCORED' });
  expect(await prisma.innings.count({ where: { gameId: oldGame.gameId } })).toBe(2);

  // The feed still works: replay starts at the oldest kept ball, and the next ball gets the next seq.
  const res = await request(testApp().app).get('/api/matches/demo/balls?since=0&limit=1');
  expect(res.body.balls[0].seq).toBe(oldGame.seq + 1);
  expect((await recordDelivery('demo')).seq).toBe(live.seq + 1);
  expect(await deleteOldBalls('demo', 48)).toBe(0);
}, 60_000);
