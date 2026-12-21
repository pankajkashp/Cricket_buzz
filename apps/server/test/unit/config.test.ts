import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRET: 'a'.repeat(32),
};

describe('loadConfig', () => {
  it('applies defaults and splits CORS origins', () => {
    const cfg = loadConfig({ ...valid, CORS_ORIGINS: 'http://a.test, http://b.test ,' });
    expect(cfg.PORT).toBe(4000);
    expect(cfg.NODE_ENV).toBe('development');
    expect(cfg.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(cfg.REDIS_URL).toBeUndefined();
  });

  it('refuses a short JWT secret with a clear message', () => {
    expect(() => loadConfig({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET must be at least 32 characters/);
  });

  it('refuses a missing DATABASE_URL', () => {
    expect(() => loadConfig({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });
});
