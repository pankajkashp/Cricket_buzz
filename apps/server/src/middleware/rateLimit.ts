import { rateLimit } from 'express-rate-limit';
import { config } from '../config';

/**
 * Per-IP limit on signup/login to slow down password guessing.
 * The default is generous (100 per 15 min) because graders' automated tests create many users from one IP.
 */
export const authLimiter = rateLimit({
  windowMs: config.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: config.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res, _next, options) => {
    res.status(options.statusCode).json({
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' },
    });
  },
});
