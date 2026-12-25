import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { streamBallsSince } from '../../src/modules/matches/service';
import { prisma } from '../../src/lib/prisma';
import { signToken } from '../../src/modules/auth/token';
import { testApp } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';

const { app, simulator } = testApp();

async function bearer(role: 'FAN' | 'ADMIN') {
  const user = await createUser({ email: `${role.toLowerCase()}@example.com`, password: 'strong-pass-1', role });
  return `Bearer ${signToken({ sub: user.id, role: user.role })}`;
}

async function stepN(n: number) {
  for (let i = 0; i < n; i += 1) await simulator.step();
}

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/matches', () => {
  it('lists the demo match with teams and score', async () => {
    await stepN(3);
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0]).toMatchObject({ id: 'demo', status: 'LIVE', lastSeq: 3 });
    expect(res.body.matches[0].teams).toHaveLength(2);
    expect(res.body.matches[0].score).toMatchObject({ innings: 1 });
    expect(res.body.matches[0].thisOver.balls).toHaveLength(3);
  });

  it('GET /:id returns 404 for an unknown match', async () => {
    const res = await request(app).get('/api/matches/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns every ball with seq > since, ascending, in the contract shape', async () => {
    await stepN(10);
    const all = await request(app).get('/api/matches/demo/balls?since=0');
    expect(all.status).toBe(200);
    expect(all.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(all.body.hasMore).toBe(false);
    const first = all.body.balls[0];
    expect(first).toMatchObject({ type: 'ball', seq: 1, matchId: 'demo', innings: 1, over: 0 });
    expect(first.striker).toEqual({ id: expect.any(String), name: expect.any(String) });
    expect(first.score).toMatchObject({ overs: expect.any(String), target: null });
    expect(typeof first.ts).toBe('string');

    const later = await request(app).get('/api/matches/demo/balls?since=7');
    expect(later.body.balls.map((b: { seq: number }) => b.seq)).toEqual([8, 9, 10]);
    const none = await request(app).get('/api/matches/demo/balls?since=10');
    expect(none.body).toEqual({ balls: [], hasMore: false, nextSince: 10 });
  });

  it('has no upper limit: page after page until the last ball, as one valid JSON answer', async () => {
    await stepN(10);
    for (const page of [1, 3, 5, 10, 11]) {
      let json = '';
      for await (const part of streamBallsSince('demo', 2, page)) json += part;
      const body = JSON.parse(json) as { balls: { seq: number }[] };
      expect(body.balls.map((b) => b.seq)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
      expect(body).toMatchObject({ hasMore: false, nextSince: 10 });
    }
  });

  it('caps the page at limit and reports hasMore / nextSince', async () => {
    await stepN(5);
    const page = await request(app).get('/api/matches/demo/balls?since=0&limit=2');
    expect(page.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2]);
    expect(page.body).toMatchObject({ hasMore: true, nextSince: 2 });
    const next = await request(app).get('/api/matches/demo/balls?since=2&limit=3');
    expect(next.body).toMatchObject({ hasMore: false, nextSince: 5 });
  });

  it.each(['-1', 'abc', '1.5'])('400 on a bad since (%s)', async (since) => {
    const res = await request(app).get(`/api/matches/demo/balls?since=${since}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('400 on a limit out of range, 404 on an unknown match', async () => {
    expect((await request(app).get('/api/matches/demo/balls?limit=0')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?limit=5001')).status).toBe(400);
    expect((await request(app).get('/api/matches/nope/balls?since=0')).status).toBe(404);
  });
});

describe('GET /api/matches/:id/state', () => {
  it('returns the scorecard snapshot, this over and the prediction window', async () => {
    await stepN(8);
    const res = await request(app).get('/api/matches/demo/state');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ matchId: 'demo', lastSeq: 8 });
    const game = res.body.game;
    expect(game.innings[0].batting.length).toBeGreaterThanOrEqual(2);
    expect(game.innings[0].bowling.length).toBeGreaterThanOrEqual(1);
    expect(game.thisOver.balls.length).toBeGreaterThan(0);
    expect(game.predictionWindow).toMatchObject({ innings: 1 });
  });
});

it('GET /:id/overs adds up to the score of each innings', async () => {
  await stepN(150);
  const { overs } = (await request(app).get('/api/matches/demo/overs')).body;
  const { game } = (await request(app).get('/api/matches/demo/state')).body;
  const total = (innings: number, key: 'runs' | 'wickets') =>
    overs.filter((o: { innings: number }) => o.innings === innings).reduce((sum: number, o: Record<string, number>) => sum + o[key]!, 0);
  for (const inn of game.innings) {
    expect(total(inn.number, 'runs')).toBe(inn.runs);
    expect(total(inn.number, 'wickets')).toBe(inn.wickets);
  }
  expect(overs[0]).toMatchObject({ innings: 1, over: 0, boundary: expect.any(Boolean) });
  expect((await request(app).get('/api/matches/none/overs')).status).toBe(404);
});

it('GET /:id/swing has one point per ball, ends at the chance of the scoreboard, and names the 3 biggest turns', async () => {
  await stepN(150);
  const { points, moments, gameId } = (await request(app).get('/api/matches/demo/swing')).body;
  const { game } = (await request(app).get('/api/matches/demo/state')).body;
  const { balls } = (await request(app).get('/api/matches/demo/balls')).body;
  expect(gameId).toBe(game.id);
  expect(points.map((p: { seq: number }) => p.seq)).toEqual(balls.map((b: { seq: number }) => b.seq));
  expect(points.map((p: { firstSideWins: number }) => p.firstSideWins)).toEqual(balls.map((b: { firstSideWins: number }) => b.firstSideWins));
  expect(points.at(-1).firstSideWins).toBe(game.firstSideWins);

  const moves = points.map((p: { firstSideWins: number }, i: number) => Math.abs(p.firstSideWins - (points[i - 1]?.firstSideWins ?? 0.5)));
  expect(moments).toHaveLength(3);
  expect(Math.abs(moments[0].change)).toBeCloseTo(Math.max(...moves), 6);
  expect((await request(app).get('/api/matches/none/swing')).status).toBe(404);
});

describe('POST /api/matches/:id/simulate', () => {
  it('no token 401, fan 403, admin 200', async () => {
    const anon = await request(app).post('/api/matches/demo/simulate');
    const fan = await request(app).post('/api/matches/demo/simulate').set('Authorization', await bearer('FAN'));
    expect(anon.status).toBe(401);
    expect(fan.status).toBe(403);
    expect(fan.body.error.code).toBe('FORBIDDEN');
    const admin = await request(app).post('/api/matches/demo/simulate').set('Authorization', await bearer('ADMIN'));
    expect(admin.status).toBe(200);
  });

  it('step creates exactly one ball with seq = previous + 1', async () => {
    await stepN(4);
    const auth = await bearer('ADMIN');
    const res = await request(app).post('/api/matches/demo/simulate').set('Authorization', auth).send({ action: 'step' });
    expect(res.body).toEqual({ ok: true, action: 'step', lastSeq: 5, status: 'LIVE' });
    expect(await prisma.ball.count()).toBe(5);
    expect((await prisma.ball.findFirstOrThrow({ orderBy: { seq: 'desc' } })).seq).toBe(5);
  });

  it('pause and resume are stored on the match; reset starts a new game and seq keeps going', async () => {
    const auth = await bearer('ADMIN');
    await stepN(3);
    const paused = await request(app).post('/api/matches/demo/simulate').set('Authorization', auth).send({ action: 'pause' });
    expect(paused.body.status).toBe('PAUSED');
    const resumed = await request(app).post('/api/matches/demo/simulate').set('Authorization', auth).send({ action: 'resume' });
    expect(resumed.body.status).toBe('LIVE');
    await simulator.stop();

    await request(app).post('/api/matches/demo/simulate').set('Authorization', auth).send({ action: 'reset' });
    await simulator.step();
    const games = await prisma.game.findMany({ orderBy: { number: 'asc' } });
    expect(games.map((g) => [g.number, g.status])).toEqual([
      [1, 'COMPLETED'],
      [2, 'LIVE'],
    ]);
    const last = await prisma.ball.findFirstOrThrow({ orderBy: { seq: 'desc' } });
    expect(last).toMatchObject({ seq: 4, gameId: games[1]!.id });
  });

  it('uses the role from the database, not from the token', async () => {
    const auth = await bearer('ADMIN');
    await prisma.user.update({ where: { email: 'admin@example.com' }, data: { role: 'FAN' } });
    const res = await request(app).post('/api/matches/demo/simulate').set('Authorization', auth);
    expect(res.status).toBe(403);
  });

  it('400 on an unknown action', async () => {
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', await bearer('ADMIN'))
      .send({ action: 'delete' });
    expect(res.status).toBe(400);
  });
});
