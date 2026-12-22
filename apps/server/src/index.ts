import http from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';
import { createBus } from './realtime/bus';
import { Hub } from './realtime/hub';
import { attachWebSocket } from './realtime/upgrade';
import { deleteOldBalls } from './simulator/cleanup';
import { SimulatorLoop } from './simulator/loop';

// The always-live demo match (id "demo", created by the seed).
const simulator = new SimulatorLoop('demo', config.SIMULATOR_INTERVAL_MS);
const bus = createBus(config.REDIS_URL);
const hub = new Hub(bus);
simulator.on('ball', (ball) => bus.publish(`match:${ball.matchId}`, ball)); // fires after the DB commit

/** Runs at boot and after every game. A failure only means old balls stay a little longer. */
function cleanUp() {
  deleteOldBalls(simulator.matchId, config.BALL_RETENTION_HOURS)
    .then((deleted) => deleted > 0 && logger.info({ deleted }, 'deleted old balls'))
    .catch((err) => logger.error({ err }, 'cleanup failed'));
}
simulator.on('ball', (ball) => ball.events.gameEnd && cleanUp());

const app = createApp({ simulator, hub });
const server = http.createServer(app);
attachWebSocket(server, hub);

server.listen(config.PORT, '0.0.0.0', () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'krikbuzz server listening');
  if (config.SIMULATOR_ENABLED) {
    cleanUp();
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
  hub.close(); // server.close() waits for open sockets, so close them first
  server.close(async (err) => {
    await bus.close();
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
