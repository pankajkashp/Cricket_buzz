import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { askRouter } from './modules/ask/routes';
import type { AskDeps } from './modules/ask/service';
import { authRouter } from './modules/auth/routes';
import { requireAuth, requireRole } from './middleware/auth';
import { chatRouter } from './modules/chat/routes';
import type { ChatDeps } from './modules/chat/service';
import { matchesRouter } from './modules/matches/routes';
import { predictionsRouter } from './modules/predictions/routes';
import type { Hub } from './realtime/hub';
import type { SimulatorLoop } from './simulator/loop';

export type AppDeps = { simulator: SimulatorLoop; hub: Hub } & ChatDeps & AskDeps;

/**
 * Builds the Express app without listening on a port.
 * index.ts attaches it to an HTTP server; tests hand it straight to supertest.
 * The simulator is passed in, so tests can give a loop that is not ticking.
 */
export function createApp(deps: AppDeps) {
  const app = express();

  app.disable('x-powered-by');
  // Our host (Render) sits behind one proxy; trust exactly one hop so req.ip is the real client IP.
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Non-browser clients (curl, graders' scripts) send no Origin: allow them.
        if (!origin || config.CORS_ORIGINS.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
    }),
  );
  app.use(express.json({ limit: '10kb' }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Log only what is useful; never headers (they can carry tokens).
      serializers: {
        req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', apiLimiter);
  // TEMPORARY: shows a caller their own address as we see it, to count the proxies in front of us.
  app.get('/api/ip', (req, res) => {
    res.json({ ip: req.ip, forwardedFor: req.headers['x-forwarded-for'] ?? null, cf: req.headers['cf-connecting-ip'] ?? null });
  });
  app.use('/api/auth', authRouter);

  app.use('/api/matches', matchesRouter(deps.simulator));
  app.use('/api/matches', predictionsRouter);
  app.use('/api/matches', chatRouter(deps));
  app.use('/api/matches', askRouter(deps));

  app.get('/api/metrics', requireAuth, requireRole('ADMIN'), (_req, res) => {
    res.json(deps.hub.metrics());
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
