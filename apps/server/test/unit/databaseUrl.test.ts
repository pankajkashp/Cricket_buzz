import { describe, expect, it } from 'vitest';
import { withConnectionSettings } from '../../src/lib/databaseUrl';

describe('withConnectionSettings', () => {
  it('leaves a local database alone', () => {
    const local = 'postgresql://u:p@localhost:5432/db';
    expect(withConnectionSettings(local)).toBe(local);
  });

  it('limits the pool and requires TLS for a hosted one, keeping an encoded password', () => {
    const url = withConnectionSettings('postgresql://postgres.ref:p%40ss@pooler.example.com:5432/postgres');
    expect(url).toBe('postgresql://postgres.ref:p%40ss@pooler.example.com:5432/postgres?connection_limit=5&sslmode=require');
  });

  it('does not override explicit settings', () => {
    const url = 'postgresql://u:p@pooler.example.com:5432/db?connection_limit=2&sslmode=verify-full';
    expect(withConnectionSettings(url)).toBe(url);
  });
});
