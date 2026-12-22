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
import { pushRouter } from './modules/push/routes';
import type { Hub } from './realtime/hub';
import type { SimulatorLoop } from './simulator/loop';
import { webApp } from './web';

export type AppDeps = { simulator: SimulatorLoop; hub: Hub } & ChatDeps & AskDeps;

/**
 * Builds the Express app without listening on a port.
 * index.ts attaches it to an HTTP server; tests hand it straight to supertest.
 * The simulator is passed in, so tests can give a loop that is not ticking.
 */
export function createApp(deps: AppDeps) {
  const app = express();

  app.disable('x-powered-by');
  // On Render a request passes 3 proxies, and X-Forwarded-For reads "client, Cloudflare, Render" (measured, see
  // docs/QUALITY.md). Counting 3 from the right gives the real client IP; anything a client wrote itself is further left.
  app.set('trust proxy', 3);

  app.use(
    helmet({
      // Everything the page needs comes from our own address: fonts and styles too, so no other host is allowed.
      contentSecurityPolicy: { directives: { fontSrc: ["'self'"], styleSrc: ["'self'"], frameAncestors: ["'none'"], connectSrc: ["'self'"] } },
    }),
  );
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
  app.use('/api/auth', authRouter);

  app.use('/api/matches', matchesRouter(deps.simulator));
  app.use('/api/matches', predictionsRouter);
  app.use('/api/matches', chatRouter(deps));
  app.use('/api/matches', askRouter(deps));

  app.use('/api/push', pushRouter);

  app.get('/api/metrics', requireAuth, requireRole('ADMIN'), (_req, res) => {
    res.json(deps.hub.metrics());
  });

  const web = webApp();
  if (web) app.use(web);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
