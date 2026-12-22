// Test-only environment. Real values come from .env in dev and from the host in production.
// Assigned (not defaulted) so tests can never touch the development database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test';
process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.SIMULATOR_ENABLED = 'false';
process.env.API_RATE_LIMIT_PER_MINUTE = '100000';
