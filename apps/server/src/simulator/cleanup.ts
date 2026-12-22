import { prisma } from '../lib/prisma';

/**
 * Keeps the free 500 MB database from filling up: deletes the balls (with their commentary and AI jobs)
 * of games that finished more than `retentionHours` ago. Returns how many balls were deleted.
 *
 * Never touched: users, predictions (so the leaderboard stays right), chat, final scores (Game, Innings)
 * and the current game. Match.lastSeq is not changed either, so seq keeps increasing and is never reused.
 */
export async function deleteOldBalls(matchId: string, retentionHours: number): Promise<number> {
  const cutoff = new Date(Date.now() - retentionHours * 60 * 60 * 1000);
  const games = await prisma.game.findMany({
    where: { matchId, status: 'COMPLETED', endedAt: { lt: cutoff }, balls: { some: {} } },
    select: { id: true },
  });

  let deleted = 0;
  for (const game of games) {
    // One short transaction per game (~230 balls), so the live simulator never waits long.
    const balls = await prisma.ball.findMany({ where: { gameId: game.id }, select: { id: true } });
    const [, result] = await prisma.$transaction([
      prisma.aiJob.deleteMany({ where: { kind: 'COMMENTARY', refId: { in: balls.map((b) => String(b.id)) } } }),
      prisma.ball.deleteMany({ where: { gameId: game.id } }), // commentary goes too (ON DELETE CASCADE)
    ]);
    deleted += result.count;
  }
  return deleted;
}
