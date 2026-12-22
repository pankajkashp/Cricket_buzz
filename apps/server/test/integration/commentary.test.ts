import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { AiUnavailableError, type LlmProvider } from '../../src/ai/provider';
import { claimJobs, CommentaryWorker } from '../../src/ai/worker';
import { prisma } from '../../src/lib/prisma';
import { LocalBus, type BusMessage } from '../../src/realtime/bus';
import { recordDelivery } from '../../src/simulator/persist';
import { testApp } from '../helpers/app';
import { resetDb, seedDemo } from '../helpers/db';

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const bowl = async (n: number) => {
  for (let i = 0; i < n; i += 1) await recordDelivery('demo');
};

function setup(llm: LlmProvider, hasFans = true) {
  const bus = new LocalBus();
  const sent: BusMessage[] = [];
  bus.subscribe('match:demo', (m) => sent.push(m));
  return { worker: new CommentaryWorker({ bus, llm, hasFans: () => hasFans, batchMs: 0 }), sent, bus };
}
/** Plays the AI: a true line for every ball except the first, which gets an invented number. */
const mostlyGood = (): LlmProvider & { calls: number } => ({
  calls: 0,
  async complete({ user }) {
    this.calls += 1;
    const balls = JSON.parse(user) as { id: number; bowler: string; batter: string; result: string }[];
    return JSON.stringify({
      lines: balls.map((b) => ({ id: b.id, text: b.id === 0 ? `${b.batter} moves to 999.` : `${b.bowler} to ${b.batter}: ${b.result}` })),
    });
  },
});

it('one request covers several balls; a bad line is replaced by the template; every ball gets exactly one line', async () => {
  await bowl(5);
  const llm = mostlyGood();
  const { worker, sent } = setup(llm);
  await worker.tick();
  await worker.tick();
  expect(llm.calls).toBe(1);
  const lines = await prisma.commentary.findMany({ orderBy: { seq: 'asc' } });
  expect(lines.map((l) => [l.seq, l.source])).toEqual([[1, 'FALLBACK'], [2, 'AI'], [3, 'AI'], [4, 'AI'], [5, 'AI']]);
  expect(sent.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5]);
  expect(sent[1]).toEqual({ type: 'commentary', matchId: 'demo', seq: 2, text: lines[1]!.text, source: 'AI' });
  expect(await prisma.aiJob.count({ where: { status: 'DONE' } })).toBe(5);

  const res = await request(testApp().app).get('/api/matches/demo/commentary?since=3');
  expect(res.body.commentary.map((l: { seq: number }) => l.seq)).toEqual([4, 5]);
});

it('nobody watching: template lines, and the AI is not asked', async () => {
  await bowl(3);
  const llm = mostlyGood();
  await setup(llm, false).worker.tick();
  expect(llm.calls).toBe(0);
  expect(await prisma.commentary.count({ where: { source: 'FALLBACK' } })).toBe(3);
});

it('AI unavailable: template at once, then the AI is left alone for a while', async () => {
  let calls = 0;
  const { worker } = setup({
    complete: () => {
      calls += 1;
      return Promise.reject(new AiUnavailableError('quota'));
    },
  });
  await bowl(2);
  await worker.tick();
  await bowl(2);
  await worker.tick();
  expect(calls).toBe(1);
  expect(await prisma.commentary.count({ where: { source: 'FALLBACK' } })).toBe(4);
});

it('two workers at the same time never get the same job', async () => {
  await bowl(20);
  const claimed = (await Promise.all(Array.from({ length: 8 }, () => claimJobs(3)))).flat();
  expect(new Set(claimed).size).toBe(claimed.length);
  const rest = await claimJobs(100);
  expect(new Set([...claimed, ...rest]).size).toBe(20);
});

it('a job of a crashed worker is taken again after 30 seconds, not before', async () => {
  await bowl(1);
  expect(await claimJobs(5)).toHaveLength(1); // "crashes" here
  expect(await claimJobs(5)).toHaveLength(0);
  await prisma.$executeRaw`UPDATE "AiJob" SET "updatedAt" = "updatedAt" - interval '31 seconds'`;
  expect(await claimJobs(5)).toHaveLength(1);
});

it('a slow AI never delays the ball: balls keep coming while it thinks', async () => {
  let answer: (text: string) => void = () => undefined;
  const { bus } = setup(mostlyGood());
  const { app, simulator, hub } = testApp(bus);
  const worker = new CommentaryWorker({ bus, llm: { complete: () => new Promise((r) => (answer = r)) }, hasFans: () => true, batchMs: 0 });
  await simulator.step();
  const thinking = worker.tick(); // the AI is now "thinking" and does not answer
  const started = Date.now();
  for (let i = 0; i < 5; i += 1) await simulator.step();
  expect(Date.now() - started).toBeLessThan(1000);
  expect((await request(app).get('/api/matches/demo/balls')).body.balls).toHaveLength(6);
  expect(await prisma.commentary.count()).toBe(0);
  while (answer.length === 0) await new Promise((r) => setTimeout(r, 5));
  answer('{"lines":[]}');
  await thinking;
  expect(await prisma.commentary.count()).toBe(1);
  hub.close();
});
