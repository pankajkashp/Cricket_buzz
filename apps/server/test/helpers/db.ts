import { prisma } from '../../src/lib/prisma';
import { hashPassword } from '../../src/modules/auth/password';

/** Empty every table (fast, keeps the schema). Only ever runs against the test database. */
export async function resetDb(): Promise<void> {
  if (!process.env.DATABASE_URL?.includes('_test')) throw new Error('refusing to reset a non-test database');
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

export async function createUser(opts: { email: string; password: string; name?: string; role?: 'FAN' | 'ADMIN' }) {
  return prisma.user.create({
    data: {
      email: opts.email,
      name: opts.name ?? 'Test User',
      role: opts.role ?? 'FAN',
      passwordHash: await hashPassword(opts.password),
    },
  });
}
