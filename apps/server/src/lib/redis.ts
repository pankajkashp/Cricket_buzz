import { Redis, type RedisOptions } from 'ioredis';
import { logger } from './logger';

/**
 * A Redis connection that fails fast: while Redis is down, commands are rejected at once instead of piling up
 * in memory, and the caller uses its local fallback. ioredis keeps reconnecting in the background.
 */
export function createRedis(url: string, name: string, options: RedisOptions = {}): Redis {
  const client = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 1, ...options });
  // There is an error event for every reconnect attempt: log only when the state changes.
  let down = false;
  client.on('ready', () => {
    down = false;
    logger.info({ name }, 'redis connected');
  });
  client.on('error', (err) => {
    if (!down) logger.warn({ name, err: err.message }, 'redis unavailable, using the local fallback');
    down = true;
  });
  return client;
}
