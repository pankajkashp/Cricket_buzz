import 'dotenv/config';
import { z } from 'zod';

/**
 * Every config value comes from the environment and is validated once at boot.
 * If something is missing or invalid the process refuses to start, with a clear message.
 */
/** Hosting dashboards store an unset value as an empty string: treat it as missing. */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const EnvSchema = z.object({
  // Safe default: if a host forgets NODE_ENV we behave like production (no error details for clients).
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url('DATABASE_URL must be a postgres connection URL'),
  // Optional: without Redis the app runs as a single instance with an in-process bus.
  REDIS_URL: optional(z.string().url()),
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
  // Generous per-IP limit on the whole REST API, against scraping and simple floods.
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(1500),
  // Sockets on one server. Protects the memory of a small host; a larger host can take more.
  MAX_WS_CLIENTS: z.coerce.number().int().positive().default(5000),
  // The demo match simulator: on by default, off in tests (tests drive it by hand).
  SIMULATOR_ENABLED: z.stringbool().default(true),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(50).max(60_000).default(2500),
  // AI. Without a key the app still works: chat uses the word filter only, commentary uses a template.
  GROQ_API_KEY: optional(z.string()),
  GROQ_MODEL_FAST: z.string().default('openai/gpt-oss-20b'),
  GROQ_MODEL_SMART: z.string().default('openai/gpt-oss-120b'),
  GROQ_MODEL_BULK: z.string().default('qwen/qwen3.8-27b'),
  GROQ_RPM: z.coerce.number().int().positive().default(10),
  GEMINI_API_KEY: optional(z.string()),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_RPM: z.coerce.number().int().positive().default(10),
  // One AI commentary request covers the balls of this many milliseconds. Shorter = fresher lines, but the daily quota ends sooner.
  COMMENTARY_BATCH_MS: z.coerce.number().int().min(1000).default(10_000),
  // Balls of games that finished longer ago than this are deleted (see simulator/cleanup.ts).
  BALL_RETENTION_HOURS: z.coerce.number().int().min(1).default(48),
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
