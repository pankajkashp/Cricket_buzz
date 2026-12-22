import 'dotenv/config';
import { z } from 'zod';

/**
 * Every config value comes from the environment and is validated once at boot.
 * If something is missing or invalid the process refuses to start, with a clear message.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url('DATABASE_URL must be a postgres connection URL'),
  // Optional: without Redis the app runs as a single instance with an in-process bus.
  REDIS_URL: z.string().url().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // Comma-separated list of allowed browser origins, e.g. "https://a.com,https://b.com".
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    ),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Per-IP limit on /api/auth/signup and /api/auth/login.
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  // The demo match simulator: on by default, off in tests (tests drive it by hand).
  SIMULATOR_ENABLED: z.stringbool().default(true),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(50).max(60_000).default(2500),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}

export const config: Config = loadConfig();
