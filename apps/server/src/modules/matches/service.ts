import { toBallDTO } from '../../cricket/ballDto';
import { currentInnings } from '../../cricket/engine';
import { ballLabel, oversText } from '../../cricket/scorecard';
import type { GameState } from '../../cricket/types';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { displayOver, scorecardView } from './scorecardView';

const teamSelect = { id: true, name: true, shortName: true, colour: true } as const;

async function getMatchOr404(id: string) {
  const match = await prisma.match.findUnique({
    where: { id },
    include: { currentGame: { include: { teamA: { select: teamSelect }, teamB: { select: teamSelect } } } },
  });
  if (!match) throw notFound(`Match ${id} not found`);
  return match;
}

/** A small live score line, or null before the first game exists. */
function scoreLine(state: GameState | null) {
  if (!state) return null;
  const inn = currentInnings(state);
  return { innings: inn.number, battingTeamId: inn.battingTeamId, runs: inn.runs, wickets: inn.wickets, overs: oversText(inn.legalBalls), target: inn.target };
}

export async function listMatches() {
  const matches = await prisma.match.findMany({
    orderBy: { id: 'asc' },
    include: { currentGame: { include: { teamA: { select: teamSelect }, teamB: { select: teamSelect } } } },
  });
  return matches.map((m) => {
    const game = m.currentGame;
    return {
      id: m.id,
      title: m.title,
      status: m.status,
      lastSeq: m.lastSeq,
      teams: game ? [game.teamA, game.teamB] : [],
      score: scoreLine(game ? (game.state as unknown as GameState) : null),
    };
  });
}

export async function getMatch(id: string) {
  const m = await getMatchOr404(id);
  const game = m.currentGame;
  return {
    match: { id: m.id, title: m.title, status: m.status, lastSeq: m.lastSeq },
    game: game
      ? {
          id: game.id,
          number: game.number,
          status: game.status,
          result: game.result,
          battingFirstId: game.battingFirstId,
          teams: [game.teamA, game.teamB],
          score: scoreLine(game.state as unknown as GameState),
        }
      : null,
  };
}

/** Everything the match screen needs in one call; after this the client only applies WS deltas. */
export async function getMatchState(id: string) {
  const m = await getMatchOr404(id);
  const game = m.currentGame;
  if (!game) return { matchId: m.id, status: m.status, lastSeq: m.lastSeq, game: null };

  const state = game.state as unknown as GameState;
  const shown = displayOver(state);
  const overBalls = shown
    ? await prisma.ball.findMany({
        where: { gameId: game.id, innings: shown.innings, over: shown.over },
        orderBy: { seq: 'asc' },
        select: { seq: true, batRuns: true, extraType: true, extraRuns: true, isWicket: true, totalRuns: true },
      })
    : [];

  return {
    matchId: m.id,
    status: m.status,
    lastSeq: m.lastSeq,
    game: {
      id: game.id,
      number: game.number,
      teams: [game.teamA, game.teamB],
      ...scorecardView(state),
      thisOver: shown && {
        ...shown,
        runs: overBalls.reduce((sum, b) => sum + b.totalRuns, 0),
        balls: overBalls.map((b) => ({ seq: b.seq, label: ballLabel(b), isWicket: b.isWicket, extraType: b.extraType, totalRuns: b.totalRuns })),
      },
    },
  };
}

/** Balls with seq > since, ascending, at most `limit`; hasMore tells the client to ask again from nextSince. */
export async function getBallsSince(id: string, since: number, limit: number) {
  await getMatchOr404(id);
  const rows = await prisma.ball.findMany({
    where: { matchId: id, seq: { gt: since } },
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
    nextSince: page.at(-1)?.seq ?? since,
  };
}
