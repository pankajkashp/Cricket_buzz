// Test-only environment. Real values come from .env in dev and from the host in production.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test';
process.env.JWT_SECRET ??= 'test-secret-that-is-at-least-32-characters-long';
process.env.CORS_ORIGINS ??= 'http://localhost:5173';
process.env.LOG_LEVEL ??= 'silent';
