import { prisma } from '../../lib/prisma';
import { EXACT_POINTS } from './scoring';

const TOP = 10;

export type LeaderboardRow = {
  rank: number;
  userId: string;
  name: string;
  points: number;
  predictions: number;
  exact: number;
  /** Share of exact hits, in percent. */
  accuracy: number;
};

/**
 * Points of all games of the match, in one aggregate query over its scored predictions.
 * Ties: more exact hits first, then whoever reached the score earlier, then the user id (so the order is stable).
 * Returns the top 10, plus `me` for a logged-in user even when outside the top 10.
 */
export async function getLeaderboard(matchId: string, userId: string | null = null) {
  const rows = await prisma.$queryRaw<LeaderboardRow[]>`
    WITH totals AS (
      SELECT p."userId", u.name,
             SUM(p.points)::int AS points,
             COUNT(*)::int AS predictions,
             (COUNT(*) FILTER (WHERE p.points = ${EXACT_POINTS}))::int AS exact,
             MAX(p."scoredAt") FILTER (WHERE p.points > 0) AS "reachedAt"
      FROM "Prediction" p JOIN "User" u ON u.id = p."userId"
      WHERE p."matchId" = ${matchId} AND p.status = 'SCORED'
      GROUP BY p."userId", u.name
    ), ranked AS (
      SELECT *, (ROW_NUMBER() OVER (ORDER BY points DESC, exact DESC, "reachedAt" ASC NULLS LAST, "userId"))::int AS rank
      FROM totals
    )
    SELECT rank, "userId", name, points, predictions, exact, ROUND(100.0 * exact / predictions)::int AS accuracy
    FROM ranked
    WHERE rank <= ${TOP} OR "userId" = ${userId}
    ORDER BY rank`;

  const leaderboard = rows.filter((r) => r.rank <= TOP);
  if (!userId) return { leaderboard };
  return { leaderboard, me: rows.find((r) => r.userId === userId) ?? null };
}
