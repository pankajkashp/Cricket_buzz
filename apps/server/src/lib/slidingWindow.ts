import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { tooMany } from './errors';
import { logger } from './logger';

export type HitResult = { allowed: boolean; retryAfterMs: number };

/** "At most `limit` hits in any `windowMs`", per key. A refused hit is not counted. */
export interface SlidingWindow {
  hit(key: string): Promise<HitResult>;
}

const SWEEP_AT = 10_000;

/** One instance: the times of the recent hits are kept in memory. */
export class MemorySlidingWindow implements SlidingWindow {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now, // replaced by a fake clock in tests
  ) {}

  async hit(key: string): Promise<HitResult> {
    const now = this.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs);
    const allowed = recent.length < this.limit;
    if (allowed) recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > SWEEP_AT) this.sweep(now);
    return { allowed, retryAfterMs: allowed ? 0 : recent[0]! + this.windowMs - now };
  }

  /** Forgets keys without a recent hit, so memory does not grow with every user ever seen. */
  private sweep(now: number): void {
    for (const [key, times] of this.hits) if ((times.at(-1) ?? 0) <= now - this.windowMs) this.hits.delete(key);
  }
}

/**
 * Same rule in Redis, shared by all instances. A Lua script runs as one step, so two parallel requests
 * can never both take the last free place. The time comes from Redis: one clock for everyone.
 */
const SCRIPT = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local window, limit = tonumber(ARGV[1]), tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) < limit then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  return -1
end
return redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2] + window - now`;

export class RedisSlidingWindow implements SlidingWindow {
  private readonly fallback: MemorySlidingWindow;

  constructor(
    private readonly redis: Redis,
    private readonly name: string,
    private readonly limit: number,
    private readonly windowMs: number,
  ) {
    this.fallback = new MemorySlidingWindow(limit, windowMs);
  }

  async hit(key: string): Promise<HitResult> {
    try {
      const redisKey = `limit:${this.name}:${key}`;
      const wait = Number(await this.redis.eval(SCRIPT, 1, redisKey, this.windowMs, this.limit, randomUUID()));
      return wait < 0 ? { allowed: true, retryAfterMs: 0 } : { allowed: false, retryAfterMs: Math.max(1, wait) };
    } catch (err) {
      // Redis is down: still limit, but per instance.
      logger.debug({ err }, 'redis limiter unavailable, using memory');
      return this.fallback.hit(key);
    }
  }
}

export function createSlidingWindow(redis: Redis | null, name: string, limit: number, windowMs: number): SlidingWindow {
  return redis ? new RedisSlidingWindow(redis, name, limit, windowMs) : new MemorySlidingWindow(limit, windowMs);
}

/** Counts one hit, or answers 429. The error handler turns retryAfterMs into a Retry-After header. */
export async function enforce(window: SlidingWindow, key: string, message: string): Promise<void> {
  const { allowed, retryAfterMs } = await window.hit(key);
  if (!allowed) throw tooMany(message, 'RATE_LIMITED', { retryAfterMs });
}
