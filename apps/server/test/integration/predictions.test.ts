import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { BallDTO } from '../../src/cricket/ballDto';
import { lockMatch } from '../../src/lib/matchLock';
import { prisma } from '../../src/lib/prisma';
import { signToken } from '../../src/modules/auth/token';
import { BUCKETS, bucketOf, pointsFor, type Bucket } from '../../src/modules/predictions/scoring';
import { createPrediction } from '../../src/modules/predictions/service';
import { settlePredictions } from '../../src/modules/predictions/settle';
import { startNewGame, recordDelivery } from '../../src/simulator/persist';
import { startServer, testApp } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';
import { TestClient, until } from '../helpers/wsClient';

const { app } = testApp();

async function fan(name: string) {
  const user = await createUser({ email: `${name}@example.com`, password: 'strong-pass-1', name });
  return { id: user.id, token: signToken({ sub: user.id, role: 'FAN' }) };
}
type Fan = Awaited<ReturnType<typeof fan>>;

const predict = (who: Fan, over: number, bucket: string = '6-10', innings = 1) =>
  request(app).post('/api/matches/demo/predictions').set('Authorization', `Bearer ${who.token}`).send({ innings, over, bucket });

/** Bowls until the condition holds; returns every ball bowled. */
async function bowlUntil(done: (ball: BallDTO) => boolean): Promise<BallDTO[]> {
  const balls = [await recordDelivery('demo')];
  while (!done(balls.at(-1)!)) balls.push(await recordDelivery('demo'));
  return balls;
}
const overEnds = (over: number, innings = 1) => (b: BallDTO) => b.events.overEnd && b.over === over && b.innings === innings;
const runsIn = (balls: BallDTO[], over: number) => balls.filter((b) => b.over === over).reduce((sum, b) => sum + b.totalRuns, 0);

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /predictions', () => {
  it('next over 201; same over again 409; started over 409; too far 400', async () => {
    const asha = await fan('asha');
    await recordDelivery('demo');
    const created = await predict(asha, 1);
    expect(created.status).toBe(201);
    expect(created.body.prediction).toMatchObject({ innings: 1, over: 1, bucket: '6-10', status: 'PENDING' });

    const again = await predict(asha, 1, '11+');
    expect([again.status, again.body.error.code]).toEqual([409, 'ALREADY_PREDICTED']);
    const started = await predict(asha, 0);
    expect([started.status, started.body.error.code]).toEqual([409, 'PREDICTION_LOCKED']);
    const far = await predict(asha, 5);
    expect([far.status, far.body.error.code]).toEqual([400, 'INVALID_OVER']);
    expect((await prisma.prediction.findFirstOrThrow()).bucket).toBe('B6_10'); // the first choice stays
  });

  it('400 on bad input, 401 without a token, 404 on an unknown match', async () => {
    const asha = await fan('asha');
    await recordDelivery('demo');
    expect((await predict(asha, 25)).status).toBe(400);
    expect((await predict(asha, 1, '7-9')).status).toBe(400);
    expect((await predict(asha, 1, '0-5', 3)).status).toBe(400);
    const body = { innings: 1, over: 1, bucket: '0-5' };
    expect((await request(app).post('/api/matches/demo/predictions').send(body)).status).toBe(401);
    const unknown = await request(app).post('/api/matches/nope/predictions').set('Authorization', `Bearer ${asha.token}`).send(body);
    expect(unknown.status).toBe(404);
  });

  it('10 identical requests at once: exactly one 201, nine 409, one row', async () => {
    const asha = await fan('asha');
    await recordDelivery('demo');
    const statuses = (await Promise.all(Array.from({ length: 10 }, () => predict(asha, 1)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, ...Array<number>(9).fill(409)]);
    expect(await prisma.prediction.count()).toBe(1);
  });

  it('RACE: when the over starts at the same moment, no accepted prediction is newer than its first ball', async () => {
    const fans = await Promise.all(Array.from({ length: 12 }, (_, i) => fan(`fan${i}`)));
    for (let over = 1; over <= 6; over += 1) {
      await bowlUntil((b) => b.events.overEnd); // the next over is open and starts with the very next ball
      const results = await Promise.all([
        ...fans.slice(0, 6).map((f) => predict(f, over)),
        recordDelivery('demo').then(() => null), // must never fail: the live feed comes first
        ...fans.slice(6).map((f) => predict(f, over)),
      ]);
      const codes = results.filter((r) => r !== null).map((r) => r.status);
      expect(codes.every((c) => c === 201 || c === 409)).toBe(true);
      expect(await prisma.prediction.count({ where: { over } })).toBe(codes.filter((c) => c === 201).length);
      expect((await predict(fans[0]!, over)).status).toBe(409);
    }
  });

  it('while a ball is being stored, a prediction waits and is then refused', async () => {
    const asha = await fan('asha');
    await bowlUntil(overEnds(0));
    const locked = await prisma.$transaction(async (tx) => {
      // The simulator's lock, held for 300 ms while it writes "over 1 has started".
      await lockMatch(tx, 'demo', 'exclusive');
      const match = await tx.match.findUniqueOrThrow({ where: { id: 'demo' } });
      const pending = predict(asha, 1).then((r) => r.body.error?.code);
      await new Promise((r) => setTimeout(r, 300));
      const game = await tx.game.findUniqueOrThrow({ where: { id: match.currentGameId! } });
      const state = game.state as { innings: { overStarted: boolean }[] };
      state.innings[0]!.overStarted = true;
      await tx.game.update({ where: { id: game.id }, data: { state } });
      return { pending };
    });
    expect(await locked.pending).toBe('PREDICTION_LOCKED');
  });
});

it('a burst of predictions does not hold up the next ball', async () => {
  await prisma.user.createMany({
    data: Array.from({ length: 2000 }, (_, i) => ({ id: `u${i}`, email: `u${i}@example.com`, name: 'Fan', passwordHash: 'x' })),
  });
  await recordDelivery('demo');
  let next = 0;
  const flood = Array.from({ length: 50 }, async () => {
    while (next < 2000) await createPrediction(`u${next++}`, 'demo', { innings: 1, over: 1, bucket: '0-5' });
  });
  await new Promise((r) => setTimeout(r, 100));
  const started = Date.now();
  await recordDelivery('demo');
  const ballMs = Date.now() - started;
  expect(next).toBeLessThan(2000); // the burst really was still running
  await Promise.all(flood);
  console.log(`ball stored in ${ballMs} ms during a burst of 2000 predictions`);
  expect(ballMs).toBeLessThan(500);
}, 30_000);

describe('scoring', () => {
  it('scores exact / adjacent / miss from the real over, extras included, and only once', async () => {
    const fans = await Promise.all(BUCKETS.map((_, i) => fan(`fan${i}`)));
    await recordDelivery('demo');
    for (const [i, bucket] of BUCKETS.entries()) expect((await predict(fans[i]!, 1, bucket)).status).toBe(201);

    const balls = await bowlUntil(overEnds(1));
    const actualRuns = runsIn(balls, 1);
    expect(await settlePredictions('demo')).toHaveLength(3);
    const read = () => prisma.prediction.findMany({ orderBy: { bucket: 'asc' } });
    const first = await read();
    expect(first.map((p) => [p.status, p.actualRuns, p.points])).toEqual(
      BUCKETS.map((b: Bucket) => ['SCORED', actualRuns, pointsFor(b, bucketOf(actualRuns))]),
    );

    expect(await settlePredictions('demo')).toEqual([]);
    expect(await read()).toEqual(first);
  });

  it('settling in parallel hands each prediction to exactly one caller', async () => {
    const asha = await fan('asha');
    await recordDelivery('demo');
    await predict(asha, 1);
    await bowlUntil(overEnds(1));
    const results = await Promise.all(Array.from({ length: 5 }, () => settlePredictions('demo')));
    expect(results.flat()).toHaveLength(1);
  });

  it('an over that never happens is VOID with 0 points', async () => {
    const asha = await fan('asha');
    await recordDelivery('demo');
    await predict(asha, 1);
    await startNewGame('demo'); // the game ends early
    await settlePredictions('demo');
    expect(await prisma.prediction.findFirstOrThrow()).toMatchObject({ status: 'VOID', points: 0, actualRuns: null });

    // The old game is only in the full history.
    const history = async (query: string) =>
      (await request(app).get(`/api/matches/demo/predictions/me${query}`).set('Authorization', `Bearer ${asha.token}`)).body.predictions;
    expect(await history('')).toEqual([]);
    expect(await history('?scope=all')).toMatchObject([{ gameNumber: 1, over: 1, status: 'VOID' }]);
  });

  it('a whole game with a prediction for every over leaves nothing PENDING', async () => {
    const asha = await fan('asha');
    let ball = await recordDelivery('demo');
    while (!ball.events.gameEnd) {
      const { window } = (await request(app).get('/api/matches/demo/predictions/window')).body;
      if (window && ball.ballInOver === 1) await predict(asha, window.over, '6-10', window.innings);
      ball = await recordDelivery('demo');
      if (ball.events.overEnd || ball.events.inningsEnd) await settlePredictions('demo');
    }
    const all = await prisma.prediction.findMany();
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter((p) => p.status === 'PENDING')).toEqual([]);
    for (const p of all.filter((x) => x.status === 'SCORED')) {
      const { _sum } = await prisma.ball.aggregate({ where: { innings: p.innings, over: p.over }, _sum: { totalRuns: true } });
      expect(p.actualRuns).toBe(_sum.totalRuns);
      expect(p.points).toBe(pointsFor('6-10', bucketOf(_sum.totalRuns!)));
    }
  }, 60_000);
});

describe('leaderboard', () => {
  async function score(who: Fan, points: number[], minute: number) {
    const { currentGameId } = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    await prisma.prediction.createMany({
      data: points.map((p, over) => ({
        userId: who.id, matchId: 'demo', gameId: currentGameId!, innings: 1, over, bucket: 'B0_5' as const,
        status: 'SCORED' as const, points: p, scoredAt: new Date(Date.UTC(2026, 11, 22, 10, minute)),
      })),
    });
  }

  it('orders by points, then exact hits, then who got there first; "me" works outside the top 10', async () => {
    await recordDelivery('demo');
    const [top, exact, early, late] = [await fan('top'), await fan('exact'), await fan('early'), await fan('late')];
    await score(top, [10, 10], 9);
    await score(late, [3, 3, 3, 3], 8);
    await score(early, [3, 3, 3, 3], 2);
    await score(exact, [10, 0, 0], 9);
    for (let i = 0; i < 9; i += 1) await score(await fan(`filler${i}`), [3], i);
    const last = await fan('last');
    await score(last, [0], 1);

    const res = await request(app).get('/api/matches/demo/leaderboard').set('Authorization', `Bearer ${last.token}`);
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toHaveLength(10);
    expect(res.body.leaderboard.slice(0, 4).map((r: { name: string }) => r.name)).toEqual(['top', 'early', 'late', 'exact']);
    expect(res.body.leaderboard[0]).toEqual({ rank: 1, userId: top.id, name: 'top', points: 20, predictions: 2, exact: 2, accuracy: 100 });
    expect(res.body.me).toMatchObject({ rank: 14, name: 'last', points: 0, accuracy: 0 });
    expect(JSON.stringify(res.body)).not.toContain('@example.com');
  });

  it('is public and empty at first; a fan without scored predictions gets me: null', async () => {
    const asha = await fan('asha');
    expect((await request(app).get('/api/matches/demo/leaderboard')).body).toEqual({ leaderboard: [] });
    const mine = await request(app).get('/api/matches/demo/leaderboard').set('Authorization', `Bearer ${asha.token}`);
    expect(mine.body).toEqual({ leaderboard: [], me: null });
    expect((await request(app).get('/api/matches/nope/leaderboard')).status).toBe(404);
  });

  it('over the live socket: the fan gets their result, everyone gets the new leaderboard', async () => {
    const server = await startServer();
    const asha = await fan('asha');
    await server.simulator.step();
    await predict(asha, 1);
    const mine = new TestClient(`${server.wsUrl}?matchId=demo&token=${asha.token}`);
    const other = new TestClient(`${server.wsUrl}?matchId=demo`);
    await until(() => mine.has('replay_complete') && other.has('replay_complete'));
    let ball = await server.simulator.step();
    while (!overEnds(1)(ball)) ball = await server.simulator.step();
    await until(() => mine.has('leaderboard') && other.has('leaderboard'));
    expect(mine.messages.find((m) => m.type === 'prediction_scored')).toMatchObject({ innings: 1, over: 1, bucket: '6-10', status: 'SCORED' });
    expect(other.has('prediction_scored')).toBe(false);
    expect(other.messages.find((m) => m.type === 'leaderboard')).toMatchObject({ top: [{ rank: 1, name: 'asha' }] });
    const history = await request(app).get('/api/matches/demo/predictions/me').set('Authorization', `Bearer ${asha.token}`);
    expect(history.body.predictions).toHaveLength(1);
    await server.close();
  });
});
