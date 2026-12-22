import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { BallDTO } from '../../src/cricket/ballDto';
import { createGame, nextDelivery } from '../../src/cricket/engine';
import { seedFrom } from '../../src/cricket/rng';
import type { GameState } from '../../src/cricket/types';
import { prisma } from '../../src/lib/prisma';
import { recordDelivery, recordIfDue } from '../../src/simulator/persist';
import { SimulatorLoop } from '../../src/simulator/loop';
import { resetDb, seedDemo } from '../helpers/db';
import { teamRefs } from '../helpers/teams';

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('restart recovery', () => {
  it('a new loop instance carries on: seq continues and the game equals an uninterrupted run', async () => {
    const first = new SimulatorLoop('demo', 50);
    for (let i = 0; i < 40; i += 1) await first.step();
    await first.stop();

    const afterRestart = new SimulatorLoop('demo', 50); // "restart": nothing kept in memory
    for (let i = 0; i < 40; i += 1) await afterRestart.step();

    const balls = await prisma.ball.findMany({ orderBy: { seq: 'asc' } });
    expect(balls.map((b) => b.seq)).toEqual(Array.from({ length: 80 }, (_, i) => i + 1));

    // The same 80 deliveries, played in memory without any restart.
    // game 1 = pairing [0, 1] of the teams sorted by id
    const sorted = teamRefs().sort((x, y) => x.id.localeCompare(y.id));
    let state: GameState = createGame([sorted[0]!, sorted[1]!], seedFrom('demo:1'));
    for (const ball of balls) {
      const r = nextDelivery(state);
      state = r.state;
      expect({ over: ball.over, batRuns: ball.batRuns, totalRuns: ball.totalRuns, bowlerId: ball.bowlerId, strikerId: ball.strikerId }).toEqual({
        over: r.delivery.over,
        batRuns: r.delivery.batRuns,
        totalRuns: r.delivery.totalRuns,
        bowlerId: r.delivery.bowlerId,
        strikerId: r.delivery.strikerId,
      });
    }
    const stored = await prisma.game.findFirstOrThrow({ where: { number: 1 } });
    expect(stored.state).toEqual(state);
  });

  it('a failure late in the transaction rolls everything back: no ball, no seq gap', async () => {
    await recordDelivery('demo'); // ball id 1, seq 1
    // Make the LAST step (queueing the AI job) fail for the next ball (id 2), after seq was incremented.
    await prisma.aiJob.create({ data: { kind: 'COMMENTARY', refId: '2' } });
    await expect(recordDelivery('demo')).rejects.toThrow();
    expect(await prisma.ball.count()).toBe(1);
    expect((await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } })).lastSeq).toBe(1);

    await prisma.aiJob.deleteMany({ where: { refId: '2' } });
    const next = await recordDelivery('demo');
    expect(next.seq).toBe(2);
  });

  it('plays a whole game, then starts game 2 with the next pairing and seq keeps increasing', async () => {
    let last: BallDTO | undefined;
    for (let i = 0; i < 400 && !last?.events.gameEnd; i += 1) last = await recordDelivery('demo');
    expect(last!.events.gameEnd).toBe(true);
    expect(last!.result).toMatch(/won by|tied/);
    const next = await recordDelivery('demo');
    expect(next.seq).toBe(last!.seq + 1);
    const games = await prisma.game.findMany({ orderBy: { number: 'asc' } });
    expect(games.map((g) => g.status)).toEqual(['COMPLETED', 'LIVE']);
    expect([games[1]!.teamAId, games[1]!.teamBId]).not.toEqual([games[0]!.teamAId, games[0]!.teamBId]);
    expect(await prisma.aiJob.count({ where: { kind: 'COMMENTARY' } })).toBe(next.seq);
  }, 60_000);
});

describe('loop timing', () => {
  it('with a 50 ms interval, 40 ticks give contiguous increasing seqs and never overlap', async () => {
    let active = 0;
    let maxActive = 0;
    const counted = async (matchId: string, minGapMs: number) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      try {
        return await recordIfDue(matchId, minGapMs);
      } finally {
        active -= 1;
      }
    };
    const loop = new SimulatorLoop('demo', 50, counted);
    const seqs: number[] = [];
    const done = new Promise<void>((resolve) => {
      loop.on('ball', (ball) => {
        seqs.push(ball.seq);
        if (seqs.length === 40) resolve();
      });
    });
    await loop.start();
    await done;
    await loop.stop();

    expect(seqs.slice(0, 40)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(maxActive).toBe(1);
  }, 20_000);

  it('two loops at once (a deploy) still bowl one ball per interval, and the second one takes over without a pause', async () => {
    const interval = 500;
    const old = new SimulatorLoop('demo', interval);
    const next = new SimulatorLoop('demo', interval);
    let behind = 0;
    for (const loop of [old, next]) loop.on('behind', () => (behind += 1));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    await old.start();
    await wait(interval * 3.5);
    await next.start(); // in the middle of an interval
    await wait(interval * 5);
    await old.stop();
    await wait(interval * 4);
    await next.stop();

    const balls = await prisma.ball.findMany({ orderBy: { seq: 'asc' } });
    const gaps = balls.slice(1).map((b, i) => b.createdAt.getTime() - balls[i]!.createdAt.getTime());
    expect(balls.length).toBeGreaterThanOrEqual(11);
    expect(behind).toBeGreaterThan(0); // they really did meet
    expect(Math.min(...gaps)).toBeGreaterThan(interval / 2);
    expect(Math.max(...gaps)).toBeLessThan(interval * 1.5);
  }, 20_000);

  it('a restart does not wait a whole interval again', async () => {
    await recordDelivery('demo');
    await new Promise((r) => setTimeout(r, 600));
    const loop = new SimulatorLoop('demo', 1000);
    const ball = new Promise((resolve) => loop.on('ball', resolve));
    const started = Date.now();
    await loop.start();
    await ball;
    await loop.stop();
    expect(Date.now() - started).toBeLessThan(700); // 400 ms are left of the interval, not 1000
  });

  it('a paused match does not tick after start()', async () => {
    await prisma.match.update({ where: { id: 'demo' }, data: { status: 'PAUSED' } });
    const loop = new SimulatorLoop('demo', 50);
    await loop.start();
    await new Promise((r) => setTimeout(r, 200));
    await loop.stop();
    expect(await prisma.ball.count()).toBe(0);
  });
});
