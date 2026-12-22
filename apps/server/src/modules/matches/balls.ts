import { toBallDTO } from '../../cricket/ballDto';
import { prisma } from '../../lib/prisma';

/** One page of stored balls with seq > since, ascending. Used by GET /balls and by the WebSocket replay. */
export async function loadBalls(matchId: string, since: number, limit: number) {
  const rows = await prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take: limit + 1, // one extra row tells us whether more exist
    include: { inningsRow: { select: { target: true } }, game: { select: { result: true } } },
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const ids = new Set(page.flatMap((b) => [b.strikerId, b.nonStrikerId, b.bowlerId, b.dismissedId ?? b.strikerId]));
  const players = await prisma.player.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
  const names = new Map(players.map((p) => [p.id, p.name]));

  return {
    balls: page.map((b) =>
      toBallDTO({ ...b, target: b.inningsRow.target, result: b.game.result }, (pid) => names.get(pid) ?? pid),
    ),
    hasMore,
  };
}
