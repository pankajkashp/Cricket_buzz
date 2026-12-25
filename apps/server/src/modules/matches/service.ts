import { currentInnings } from '../../cricket/engine';
import { ballLabel, oversText } from '../../cricket/scorecard';
import type { GameState } from '../../cricket/types';
import { firstSideWins, turningPoints } from '../../cricket/winChance';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { templateLine } from '../../ai/commentary';
import { loadBalls, loadBallsBySeqs } from './balls';
import { displayOver, scorecardView } from './scorecardView';

const teamSelect = { id: true, name: true, shortName: true, colour: true } as const;

export async function getMatchOr404(id: string) {
  const match = await prisma.match.findUnique({
    where: { id },
    include: { currentGame: { include: { teamA: { select: teamSelect }, teamB: { select: teamSelect } } } },
  });
  if (!match) throw notFound(`Match ${id} not found`);
  return match;
}

/** Changes with every ball, every new game, and when the match is paused or resumed. */
export async function matchVersion(id: string): Promise<string> {
  const match = await prisma.match.findUnique({ where: { id }, select: { lastSeq: true, status: true, currentGameId: true } });
  if (!match) throw notFound(`Match ${id} not found`);
  return `${match.currentGameId} ${match.lastSeq} ${match.status}`;
}

/** A small live score line, or null before the first game exists. */
function scoreLine(state: GameState | null) {
  if (!state) return null;
  const inn = currentInnings(state);
  return { innings: inn.number, battingTeamId: inn.battingTeamId, runs: inn.runs, wickets: inn.wickets, overs: oversText(inn.legalBalls), target: inn.target };
}

/** The deliveries of the over on display, for the chip strip. */
async function loadThisOver(gameId: string, state: GameState) {
  const shown = displayOver(state);
  if (!shown) return null;
  const balls = await prisma.ball.findMany({
    where: { gameId, innings: shown.innings, over: shown.over },
    orderBy: { seq: 'asc' },
    select: { seq: true, batRuns: true, extraType: true, extraRuns: true, isWicket: true, totalRuns: true },
  });
  return {
    ...shown,
    runs: balls.reduce((sum, b) => sum + b.totalRuns, 0),
    balls: balls.map((b) => ({ seq: b.seq, label: ballLabel(b), isWicket: b.isWicket, extraType: b.extraType, totalRuns: b.totalRuns })),
  };
}

export async function listMatches() {
  const matches = await prisma.match.findMany({
    orderBy: { id: 'asc' },
    include: { currentGame: { include: { teamA: { select: teamSelect }, teamB: { select: teamSelect } } } },
  });
  return Promise.all(matches.map(async (m) => {
    const game = m.currentGame;
    const state = game ? (game.state as unknown as GameState) : null;
    return {
      id: m.id,
      title: m.title,
      status: m.status,
      lastSeq: m.lastSeq,
      teams: game ? [game.teamA, game.teamB] : [],
      score: scoreLine(state),
      thisOver: game && state ? await loadThisOver(game.id, state) : null,
    };
  }));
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
  return {
    matchId: m.id,
    status: m.status,
    lastSeq: m.lastSeq,
    game: {
      id: game.id,
      number: game.number,
      teams: [game.teamA, game.teamB],
      ...scorecardView(state),
      thisOver: await loadThisOver(game.id, state),
    },
  };
}

/** Balls with seq > since, ascending, at most `limit`; hasMore tells the client to ask again from nextSince. */
export async function getBallsSince(id: string, since: number, limit: number) {
  await getMatchOr404(id);
  const { balls, hasMore } = await loadBalls(id, since, limit);
  return { balls, hasMore, nextSince: balls.at(-1)?.seq ?? since };
}

const PAGE = 1000;

/**
 * Every ball with seq > since, as the text of `{"balls":[…]}`. Two days of balls are about 40 MB, so they are read and
 * sent page by page: the server never holds more than one page per request.
 */
export async function* streamBallsSince(id: string, since: number, page = PAGE): AsyncGenerator<string> {
  yield '{"balls":[';
  let separator = '';
  for (let more = true; more; ) {
    const { balls, hasMore } = await loadBalls(id, since, page);
    if (balls.length > 0) yield separator + balls.map((b) => JSON.stringify(b)).join(',');
    separator = ',';
    since = balls.at(-1)?.seq ?? since;
    more = hasMore;
  }
  yield `],"hasMore":false,"nextSince":${since}}`;
}

export async function getCommentarySince(id: string, since: number, limit: number) {
  await getMatchOr404(id);
  return prisma.commentary.findMany({
    where: { matchId: id, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take: limit,
    select: { seq: true, text: true, source: true },
  });
}

export type OverTotal = { innings: number; over: number; runs: number; wickets: number; boundary: boolean };

/** Runs, wickets and "had a four or six" for every over of the current game: the data of the charts. */
export async function getOvers(id: string): Promise<OverTotal[]> {
  const { currentGameId } = await getMatchOr404(id);
  if (!currentGameId) return [];
  return prisma.$queryRaw<OverTotal[]>`
    SELECT innings, "over", SUM("totalRuns")::int AS runs, (COUNT(*) FILTER (WHERE "isWicket"))::int AS wickets,
           BOOL_OR("batRuns" IN (4, 6)) AS boundary
    FROM "Ball" WHERE "gameId" = ${currentGameId}
    GROUP BY innings, "over" ORDER BY innings, "over"`;
}

const TURNING_POINTS = 3;

/** How the chance to win moved over the current game: one point per ball, and the 3 balls that changed it most. */
export async function getSwing(id: string) {
  const { currentGameId } = await getMatchOr404(id);
  if (!currentGameId) return { gameId: null, points: [], moments: [] };
  const rows = await prisma.ball.findMany({
    where: { gameId: currentGameId },
    orderBy: { seq: 'asc' },
    select: { seq: true, innings: true, scoreRuns: true, scoreWickets: true, scoreLegalBalls: true, inningsRow: { select: { target: true } } },
  });
  const points = rows.map((b) => ({
    seq: b.seq,
    innings: b.innings,
    legalBalls: b.scoreLegalBalls,
    firstSideWins: firstSideWins({ innings: b.innings, runs: b.scoreRuns, wickets: b.scoreWickets, legalBalls: b.scoreLegalBalls, target: b.inningsRow.target }),
  }));
  const turns = turningPoints(points, TURNING_POINTS);
  const balls = new Map((await loadBallsBySeqs(id, turns.map((t) => t.seq))).map((b) => [b.seq, b]));
  return {
    gameId: currentGameId,
    points,
    moments: turns.map(({ seq, change }) => {
      const ball = balls.get(seq)!;
      return { seq, change, innings: ball.innings, over: `${ball.over}.${ball.ballInOver}`, text: templateLine(ball) };
    }),
  };
}
