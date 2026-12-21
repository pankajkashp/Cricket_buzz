import jwt from 'jsonwebtoken';
import { config } from '../../config';

export type Role = 'FAN' | 'ADMIN';
export type TokenClaims = { sub: string; role: Role };

const ISSUER = 'krikbuzz';
const ALGORITHM = 'HS256';
export const TOKEN_TTL_SECONDS = 24 * 60 * 60;

export function signToken(claims: TokenClaims): string {
  return jwt.sign({ role: claims.role }, config.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: claims.sub,
    issuer: ISSUER,
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

/** Throws on a bad signature, wrong algorithm, wrong issuer or an expired token. */
export function verifyToken(token: string): TokenClaims {
  const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: [ALGORITHM], issuer: ISSUER });
  if (typeof payload === 'string' || typeof payload.sub !== 'string') throw new Error('invalid token payload');
  const role = payload.role === 'ADMIN' ? 'ADMIN' : 'FAN';
  return { sub: payload.sub, role };
}
