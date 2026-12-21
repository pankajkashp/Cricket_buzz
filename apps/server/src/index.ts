import http from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';

const app = createApp();
const server = http.createServer(app);

server.listen(config.PORT, '0.0.0.0', () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'krikbuzz server listening');
});

let shuttingDown = false;

/** Stop accepting connections, let in-flight requests finish, then exit. Force-exit after 10 s. */
function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => {
    logger.warn('forced exit after timeout');
    process.exit(1);
  }, 10_000);
  force.unref();
  server.close(async (err) => {
    await disconnectPrisma().catch(() => undefined);
    if (err) {
      logger.error({ err }, 'error while closing server');
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
