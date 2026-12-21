import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { forbidden, unauthorized } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { toPublicUser, type PublicUser } from '../modules/auth/service';
import { verifyToken, type Role } from '../modules/auth/token';

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/** Verifies the token, then loads the user from the DB so a deleted user or changed role takes effect at once. */
async function resolveUser(req: Request): Promise<PublicUser | null> {
  const token = bearerToken(req);
  if (!token) return null;
  let sub: string;
  try {
    sub = verifyToken(token).sub;
  } catch {
    throw unauthorized('Invalid or expired token');
  }
  const user = await prisma.user.findUnique({ where: { id: sub }, select: { id: true, email: true, name: true, role: true } });
  if (!user) throw unauthorized('Invalid or expired token');
  return toPublicUser(user);
}

export const requireAuth: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  const user = await resolveUser(req);
  if (!user) throw unauthorized();
  req.user = user;
  next();
};

/** Attaches req.user when a valid token is sent; anonymous requests pass through. A bad token is still a 401. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const user = await resolveUser(req);
  if (user) req.user = user;
  next();
};

/** Use after requireAuth. The role comes from the DB row, never from the token alone. */
export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (req.user.role !== role) throw forbidden();
    next();
  };
}
