import { PrismaClient } from '@prisma/client';
import { config } from '../config';

/** One Prisma client (and one connection pool) for the whole process. */
export const prisma = new PrismaClient({
  log: config.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
