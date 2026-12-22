import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { logger } from '../lib/logger';
import { createRedis } from '../lib/redis';

/** Anything we fan out to clients: a JSON object with a "type" (ball, commentary, chat, ...). */
export type BusMessage = { type: string } & Record<string, unknown>;
export type BusHandler = (msg: BusMessage) => void;

/** Channels: "match:<id>" for everyone watching a match, "user:<id>" for one user's personal events. */
export interface Bus {
  publish(channel: string, msg: BusMessage): void;
  /** Returns the unsubscribe function. */
  subscribe(channel: string, handler: BusHandler): () => void;
  close(): Promise<void>;
}

/** In-process delivery only: one instance, no Redis. */
export class LocalBus implements Bus {
  private readonly handlers = new Map<string, Set<BusHandler>>();

  publish(channel: string, msg: BusMessage): void {
    this.deliver(channel, msg);
  }

  subscribe(channel: string, handler: BusHandler): () => void {
    const set = this.handlers.get(channel) ?? new Set();
    this.handlers.set(channel, set.add(handler));
    return () => {
      set.delete(handler);
      if (set.size === 0 && this.handlers.get(channel) === set) this.handlers.delete(channel);
    };
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }

  protected deliver(channel: string, msg: BusMessage): void {
    for (const handler of this.handlers.get(channel) ?? []) {
      try {
        handler(msg);
      } catch (err) {
        logger.error({ err, channel }, 'bus handler failed');
      }
    }
  }
}

/**
 * Local delivery first, then Redis for the OTHER instances.
 * Each message carries the sender's instance id, and an instance ignores its own messages coming back.
 * So if Redis is down, fans on this instance notice nothing; only cross-instance delivery stops,
 * and the hub repairs that from the DB as soon as it sees a gap in seq.
 */
export class RedisBus extends LocalBus {
  private readonly instanceId = randomUUID();
  private readonly pub: Redis;
  private readonly sub: Redis; // a subscribed Redis connection cannot publish, so we need two

  /** The prefix keeps apps apart that share one Redis: only servers with the same prefix hear each other. */
  constructor(
    url: string,
    private readonly prefix = 'krikbuzz:',
  ) {
    super();
    this.pub = createRedis(url, 'pub');
    // Unlike the others, this one waits for Redis, and it resubscribes by itself after a reconnect.
    this.sub = createRedis(url, 'sub', { enableOfflineQueue: true, maxRetriesPerRequest: null });
    this.sub.on('pmessage', (_pattern, channel, raw) => this.receive(channel, raw));
    this.sub.psubscribe(`${prefix}*`).catch((err) => logger.warn({ err: err.message }, 'redis subscribe failed'));
  }

  override publish(channel: string, msg: BusMessage): void {
    super.publish(channel, msg);
    this.pub
      .publish(this.prefix + channel, JSON.stringify({ from: this.instanceId, msg }))
      .catch((err) => logger.debug({ err: err.message }, 'redis publish skipped'));
  }

  override async close(): Promise<void> {
    await super.close();
    this.pub.disconnect();
    this.sub.disconnect();
  }

  private receive(channel: string, raw: string): void {
    try {
      const { from, msg } = JSON.parse(raw) as { from: string; msg: BusMessage };
      if (from !== this.instanceId) this.deliver(channel.slice(this.prefix.length), msg);
    } catch (err) {
      logger.warn({ err, channel }, 'ignored a malformed redis message');
    }
  }
}

export function createBus(redisUrl: string | undefined): Bus {
  return redisUrl ? new RedisBus(redisUrl) : new LocalBus();
}
