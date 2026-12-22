import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { logger } from '../lib/logger';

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

const PREFIX = 'krikbuzz:';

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

  constructor(url: string) {
    super();
    // No offline queue: during an outage we drop cross-instance messages instead of hoarding them in memory.
    this.pub = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    this.sub = new Redis(url, { maxRetriesPerRequest: null }); // resubscribes by itself after a reconnect
    this.logStatus(this.pub, 'pub');
    this.logStatus(this.sub, 'sub');
    this.sub.on('pmessage', (_pattern, channel, raw) => this.receive(channel, raw));
    this.sub.psubscribe(`${PREFIX}*`).catch((err) => logger.warn({ err: err.message }, 'redis subscribe failed'));
  }

  override publish(channel: string, msg: BusMessage): void {
    super.publish(channel, msg);
    this.pub
      .publish(PREFIX + channel, JSON.stringify({ from: this.instanceId, msg }))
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
      if (from !== this.instanceId) this.deliver(channel.slice(PREFIX.length), msg);
    } catch (err) {
      logger.warn({ err, channel }, 'ignored a malformed redis message');
    }
  }

  /** ioredis retries forever and emits an error per attempt: log only when the state changes. */
  private logStatus(client: Redis, name: string): void {
    let down = false;
    client.on('ready', () => {
      down = false;
      logger.info({ name }, 'redis connected');
    });
    client.on('error', (err) => {
      if (!down) logger.warn({ name, err: err.message }, 'redis unavailable: running with local delivery');
      down = true;
    });
  }
}

export function createBus(redisUrl: string | undefined): Bus {
  return redisUrl ? new RedisBus(redisUrl) : new LocalBus();
}
