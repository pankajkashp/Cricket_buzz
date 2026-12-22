import type { Prediction } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { BUCKETS, TO_DB, bucketOf, pointsFor } from './scoring';

/**
 * Settles every PENDING prediction of a match whose over is decided:
 * - the over was completed → SCORED, from the runs stored in the DB (extras included)
 * - the innings or game ended before the over was completed → VOID, 0 points
 * Overs that are still open stay PENDING. Returns only the predictions changed by THIS call.
 *
 * Safe to run any number of times, even in parallel: each UPDATE has `status = 'PENDING'` in its WHERE,
 * so a settled prediction can never be scored again. That is also why running it at boot
 * is enough to repair a crash between "ball stored" and "predictions scored".
 */
export async function settlePredictions(matchId: string): Promise<Prediction[]> {
  const pendingOvers = await prisma.prediction.groupBy({
    by: ['gameId', 'innings', 'over'],
    where: { matchId, status: 'PENDING' },
  });

  const settled: Prediction[] = [];
  for (const { gameId, innings, over } of pendingOvers) {
    // Read "has it ended?" before looking at the balls: once it has ended, no more balls can come.
    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { status: true, innings: { where: { number: innings }, select: { status: true } } },
    });
    const ended = game.status === 'COMPLETED' || game.innings[0]?.status === 'COMPLETED';

    const where = { gameId, innings, over };
    const pending = { ...where, status: 'PENDING' as const };
    const scoredAt = new Date();

    if (await prisma.ball.findFirst({ where: { ...where, overEnd: true }, select: { id: true } })) {
      const { _sum } = await prisma.ball.aggregate({ where, _sum: { totalRuns: true } });
      const actualRuns = _sum.totalRuns ?? 0;
      for (const bucket of BUCKETS) {
        const points = pointsFor(bucket, bucketOf(actualRuns));
        settled.push(
          ...(await prisma.prediction.updateManyAndReturn({
            where: { ...pending, bucket: TO_DB[bucket] },
            data: { status: 'SCORED', actualRuns, points, scoredAt },
          })),
        );
      }
    } else if (ended) {
      settled.push(...(await prisma.prediction.updateManyAndReturn({ where: pending, data: { status: 'VOID', scoredAt } })));
    }
  }
  return settled;
}
