import pino from 'pino';
import { config } from '../config';

/** One shared logger. Pretty output only in development; JSON lines everywhere else. */
export const logger = pino({
  level: config.LOG_LEVEL,
  base: undefined,
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash', '*.token'],
  ...(config.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } } }
    : {}),
});
