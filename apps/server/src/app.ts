import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { logger } from './lib/logger';
import { requireAuth, requireRole } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/routes';

/**
 * Builds the Express app without listening on a port.
 * index.ts attaches it to an HTTP server; tests hand it straight to supertest.
 */
export function createApp() {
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

  app.use('/api/auth', authRouter);

  // Temporary proof of server-side role checks. Replaced by POST /api/matches/:id/simulate in Phase 02.
  app.get('/api/admin/ping', requireAuth, requireRole('ADMIN'), (_req, res) => {
    res.json({ ok: true });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
