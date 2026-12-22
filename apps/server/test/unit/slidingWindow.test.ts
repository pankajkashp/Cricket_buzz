import { afterAll, describe, expect, it } from 'vitest';
import { createRedis } from '../../src/lib/redis';
import { MemorySlidingWindow, RedisSlidingWindow } from '../../src/lib/slidingWindow';

const redis = createRedis(process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379', 'test');
afterAll(() => redis.disconnect());
const key = () => `test-${Math.random()}`;

describe('memory window', () => {
  it('allows 5, refuses the 6th, and frees one place when the oldest hit leaves the window', async () => {
    let now = 0;
    const window = new MemorySlidingWindow(5, 10_000, () => now);
    for (let i = 0; i < 5; i += 1) {
      now = i * 1000; // hits at 0, 1, 2, 3 and 4 s
      expect(await window.hit('a')).toEqual({ allowed: true, retryAfterMs: 0 });
    }
    now = 5000;
    expect(await window.hit('a')).toEqual({ allowed: false, retryAfterMs: 5000 });
    expect((await window.hit('b')).allowed).toBe(true);
    now = 10_000; // the hit from 0 s is out, the one from 1 s is not
    expect((await window.hit('a')).allowed).toBe(true);
    expect(await window.hit('a')).toEqual({ allowed: false, retryAfterMs: 1000 });
  });

  it('a burst around a window edge is still limited (a fixed window would let 10 through)', async () => {
    let now = 9_900;
    const window = new MemorySlidingWindow(5, 10_000, () => now);
    for (let i = 0; i < 5; i += 1) await window.hit('a');
    now = 10_100;
    expect((await window.hit('a')).allowed).toBe(false);
  });
});

describe('redis window', () => {
  it('counts parallel hits exactly and recovers after the window', async () => {
    const window = new RedisSlidingWindow(redis, 'test', 5, 400);
    if (redis.status !== 'ready') await new Promise((r) => redis.once('ready', r));
    const id = key();
    const results = await Promise.all(Array.from({ length: 20 }, () => window.hit(id)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    const refused = results.find((r) => !r.allowed)!;
    expect(refused.retryAfterMs).toBeGreaterThan(0);
    expect(refused.retryAfterMs).toBeLessThanOrEqual(400);
    await new Promise((r) => setTimeout(r, 450));
    expect((await window.hit(id)).allowed).toBe(true);
  });

  it('still limits when Redis is unreachable', async () => {
    const dead = createRedis('redis://127.0.0.1:1', 'dead');
    const window = new RedisSlidingWindow(dead, 'test', 2, 10_000);
    const id = key();
    const allowed = [await window.hit(id), await window.hit(id), await window.hit(id)].map((r) => r.allowed);
    expect(allowed).toEqual([true, true, false]);
    dead.disconnect();
  });
});
