import http from 'node:http';
import { createLlm } from './ai';
import { CommentaryWorker } from './ai/worker';
import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';
import { createRedis } from './lib/redis';
import { createSlidingWindow } from './lib/slidingWindow';
import { ASK_LIMIT, ASK_WINDOW_MS } from './modules/ask/service';
import { CHAT_LIMIT, CHAT_WINDOW_MS } from './modules/chat/service';
import { createBus } from './realtime/bus';
import { Hub } from './realtime/hub';
import { attachWebSocket } from './realtime/upgrade';
import { catchUp, connectAfterBall } from './simulator/afterBall';
import { SimulatorLoop } from './simulator/loop';

// The always-live demo match (id "demo", created by the seed).
const simulator = new SimulatorLoop('demo', config.SIMULATOR_INTERVAL_MS);
const bus = createBus(config.REDIS_URL);
const hub = new Hub(bus);
simulator.on('behind', () => {
  hub.catchUp(simulator.matchId).catch((err) => logger.error({ err }, 'showing the missed balls failed'));
});

const redis = config.REDIS_URL ? createRedis(config.REDIS_URL, 'limits') : null;
const llm = createLlm(config);
connectAfterBall(simulator, bus, llm, () => hub.clientCount > 0);
const commentary = new CommentaryWorker({
  bus,
  llm,
  hasFans: () => hub.clientCount > 0,
  batchMs: config.COMMENTARY_BATCH_MS,
});
const app = createApp({
  simulator,
  hub,
  bus,
  llm,
  chatLimiter: createSlidingWindow(redis, 'chat', CHAT_LIMIT, CHAT_WINDOW_MS),
  askLimiter: createSlidingWindow(redis, 'ask', ASK_LIMIT, ASK_WINDOW_MS),
});
const server = http.createServer(app);
attachWebSocket(server, hub);

server.listen(config.PORT, '0.0.0.0', () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'krikbuzz server listening');
  if (config.SIMULATOR_ENABLED) {
    // Finish whatever a crash or a long sleep left undone.
    catchUp(simulator.matchId, bus).catch((err) => logger.error({ err }, 'catch-up at boot failed'));
    commentary.start();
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
    await commentary.stop();
    await bus.close();
    redis?.disconnect();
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
