import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { config } from '../config';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

type ErrorBody = { error: { code: string; message: string; details?: unknown } };

/** Prisma: could not connect (P1001, P1002), connection closed (P1017), no free connection in time (P2024). */
const isDatabaseDown = (err: { code?: string; errorCode?: string; name?: string } | undefined) =>
  err?.name === 'PrismaClientInitializationError' || ['P1001', 'P1002', 'P1017', 'P2024'].includes(err?.code ?? '');

/** Unknown routes get the same error shape as everything else. */
export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ErrorBody = { error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } };
  res.status(404).json(body);
};

/**
 * The single place where errors become HTTP responses.
 * - ZodError → 400 with the field issues
 * - AppError → its own status and code
 * - body-parser errors (bad JSON, body too large) → their 4xx status
 * - database not reachable → 503
 * - anything else → 500, and the internals are never sent to the client
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof AppError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details !== undefined) body.error.details = err.details;
    const { retryAfterMs } = (err.details ?? {}) as { retryAfterMs?: number };
    if (retryAfterMs) res.setHeader('Retry-After', Math.ceil(retryAfterMs / 1000));
    res.status(err.status).json(body);
    return;
  }

  // express.json() raises errors with a `status` and a `type` (e.g. entity.too.large, entity.parse.failed).
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status >= 400 && status < 500) {
    const code = err.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    const message = err.type === 'entity.parse.failed' ? 'Malformed JSON body' : String(err.message ?? 'Bad request');
    res.status(status).json({ error: { code, message } } satisfies ErrorBody);
    return;
  }

  if (isDatabaseDown(err)) {
    logger.error({ code: err.code ?? err.errorCode, path: req.path }, 'database not reachable');
    const body: ErrorBody = { error: { code: 'UNAVAILABLE', message: 'The scorebook cannot be reached right now. Try again in a moment.' } };
    res.status(503).set('Retry-After', '5').json(body);
    return;
  }

  logger.error({ err, method: req.method, path: req.path }, 'unhandled error');
  const body: ErrorBody = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong',
      ...(config.NODE_ENV !== 'development' ? {} : { details: String(err?.stack ?? err) }),
    },
  };
  res.status(500).json(body);
};
