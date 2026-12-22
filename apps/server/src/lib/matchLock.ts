import type { Prisma } from '@prisma/client';

/**
 * One lock per match, held until the transaction ends. Always take it FIRST in a transaction.
 * - 'exclusive': the simulator, while it stores a ball
 * - 'shared': a fan predicting. Fans do not wait for each other, only for a ball being stored.
 *
 * Why an advisory lock and not SELECT ... FOR SHARE on the match row: row locks let new sharers in while a
 * writer waits, so a burst of predictions could hold up the next ball. The advisory lock queue is fair:
 * once the simulator is waiting, later fans queue behind it.
 */
export async function lockMatch(tx: Prisma.TransactionClient, matchId: string, mode: 'shared' | 'exclusive') {
  // hashtext() turns the text id into the integer key that advisory locks need.
  if (mode === 'exclusive') await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${matchId}))`;
  else await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${matchId}))`;
}
