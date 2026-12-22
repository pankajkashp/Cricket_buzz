import { Prisma } from '@prisma/client';
import { toBallDTO } from '../../cricket/ballDto';
import { prisma } from '../../lib/prisma';

const include = { inningsRow: { select: { target: true } }, game: { select: { result: true } } } satisfies Prisma.BallInclude;
type BallRow = Prisma.BallGetPayload<{ include: typeof include }>;

/** Adds the player names and gives every row the public ball shape. */
async function toDTOs(rows: BallRow[]) {
  const ids = new Set(rows.flatMap((b) => [b.strikerId, b.nonStrikerId, b.bowlerId, b.dismissedId ?? b.strikerId]));
  const players = await prisma.player.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
  const names = new Map(players.map((p) => [p.id, p.name]));
  return rows.map((b) => toBallDTO({ ...b, target: b.inningsRow.target, result: b.game.result }, (id) => names.get(id) ?? id));
}

/** One page of stored balls with seq > since, ascending. Used by GET /balls and by the WebSocket replay. */
export async function loadBalls(matchId: string, since: number, limit: number) {
  const rows = await prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take: limit + 1, // one extra row tells us whether more exist
    include,
  });
  return { balls: await toDTOs(rows.slice(0, limit)), hasMore: rows.length > limit };
}

/** Balls by database id, with that id, ascending. Used by the commentary worker. */
export async function loadBallsByIds(ids: number[]) {
  const rows = await prisma.ball.findMany({ where: { id: { in: ids } }, orderBy: { seq: 'asc' }, include });
  const balls = await toDTOs(rows);
  return rows.map((row, i) => ({ id: row.id, ball: balls[i]! }));
}

/** Balls by seq, ascending. Used to show the evidence behind an answer. */
export async function loadBallsBySeqs(matchId: string, seqs: number[]) {
  return toDTOs(await prisma.ball.findMany({ where: { matchId, seq: { in: seqs } }, orderBy: { seq: 'asc' }, include }));
}
