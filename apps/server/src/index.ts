import http from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';
import { SimulatorLoop } from './simulator/loop';

// The always-live demo match (id "demo", created by the seed).
const simulator = new SimulatorLoop('demo', config.SIMULATOR_INTERVAL_MS);
const app = createApp({ simulator });
const server = http.createServer(app);

server.listen(config.PORT, '0.0.0.0', () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'krikbuzz server listening');
  if (config.SIMULATOR_ENABLED) {
    simulator.start().catch((err) => logger.error({ err }, 'simulator failed to start'));
  }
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
  void simulator.stop(); // no new ticks; a running tick finishes its transaction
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
