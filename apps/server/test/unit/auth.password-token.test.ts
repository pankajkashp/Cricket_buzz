import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/modules/auth/password';
import { signToken, verifyToken } from '../../src/modules/auth/token';

describe('password hashing (argon2id)', () => {
  it('hashes with argon2id and verifies the right password only', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('correct horse battery');
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'wrong password')).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('same-password')).not.toBe(await hashPassword('same-password'));
  });

  it('returns false (not a crash) for a malformed hash', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});

describe('JWT', () => {
  const secret = process.env.JWT_SECRET!;

  it('round-trips the subject and role', () => {
    const token = signToken({ sub: 'user-1', role: 'ADMIN' });
    expect(verifyToken(token)).toEqual({ sub: 'user-1', role: 'ADMIN' });
  });

  it('rejects a token signed with another secret', () => {
    const token = jwt.sign({ role: 'ADMIN' }, 'x'.repeat(40), { subject: 'u', issuer: 'krikbuzz' });
    expect(() => verifyToken(token)).toThrow();
  });

  it('rejects an expired token', () => {
    const token = jwt.sign({ role: 'FAN' }, secret, { subject: 'u', issuer: 'krikbuzz', expiresIn: -10 });
    expect(() => verifyToken(token)).toThrow(/expired/);
  });

  it('rejects a wrong issuer and the "none" algorithm', () => {
    const wrongIssuer = jwt.sign({ role: 'FAN' }, secret, { subject: 'u', issuer: 'someone-else' });
    expect(() => verifyToken(wrongIssuer)).toThrow();
    const unsigned = jwt.sign({ role: 'ADMIN' }, '', { subject: 'u', issuer: 'krikbuzz', algorithm: 'none' });
    expect(() => verifyToken(unsigned)).toThrow();
  });
});
