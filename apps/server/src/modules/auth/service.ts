import { Prisma, type User } from '@prisma/client';
import { conflict, unauthorized } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { getDummyHash, hashPassword, verifyPassword } from './password';
import type { LoginInput, SignupInput } from './schemas';
import { signToken } from './token';

export type PublicUser = { id: string; email: string; name: string; role: 'FAN' | 'ADMIN' };
export type AuthResult = { token: string; user: PublicUser };

/** The only shape a user ever leaves the server in. Never includes passwordHash. */
export function toPublicUser(user: Pick<User, 'id' | 'email' | 'name' | 'role'>): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

function issue(user: User): AuthResult {
  return { token: signToken({ sub: user.id, role: user.role }), user: toPublicUser(user) };
}

export async function signup(input: SignupInput): Promise<AuthResult> {
  const passwordHash = await hashPassword(input.password);
  try {
    // Role is hard-coded: sign-up can only ever create a fan.
    const user = await prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash, role: 'FAN' },
    });
    return issue(user);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    }
    throw err;
  }
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Same work and the same answer whether the email exists or not, so login can't be used to find accounts.
  const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);
  if (!user || !ok) throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  return issue(user);
}
