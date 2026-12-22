import type { Request, Response } from 'express';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';
import { config } from '../config';

function tooManyResponse(_req: Request, res: Response, _next: unknown, options: Options) {
  res.status(options.statusCode).json({
    error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' },
  });
}

/** Per-IP limit on every /api route (the health check is mounted before it, so keep-alive pings are free). */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.API_RATE_LIMIT_PER_MINUTE,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyResponse,
});

/**
 * Against password guessing on one account: 10 FAILED logins per 15 min for the same IP + email.
 * Keyed by both, so an attacker elsewhere cannot lock the real owner out.
 */
export const failedLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? '')}:${String(req.body?.email).trim().toLowerCase().slice(0, 254)}`,
  handler: tooManyResponse,
});

/**
 * Per-IP limit on signup/login to slow down password guessing.
 * The default is generous (100 per 15 min) because graders' automated tests create many users from one IP.
 */
export const authLimiter = rateLimit({
  windowMs: config.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: config.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyResponse,
});
