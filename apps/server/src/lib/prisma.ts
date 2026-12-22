import { PrismaClient } from '@prisma/client';
import { config } from '../config';
import { withConnectionSettings } from './databaseUrl';

/** One Prisma client (and one connection pool) for the whole process. */
export const prisma = new PrismaClient({
  datasourceUrl: withConnectionSettings(config.DATABASE_URL),
  log: config.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
