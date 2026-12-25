import { oversText, requiredRunRate, requiredRuns, runRate } from './scorecard';
import type { ExtraType, WicketType } from './types';
import { firstSideWins } from './winChance';

/** The stored fields of one ball (a Prisma Ball row fits this type) plus its innings target and game result. */
export type BallRecord = {
  matchId: string;
  seq: number;
  gameId: string;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraType: ExtraType | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedId: string | null;
  freeHit: boolean;
  scoreRuns: number;
  scoreWickets: number;
  scoreLegalBalls: number;
  overEnd: boolean;
  inningsEnd: boolean;
  gameEnd: boolean;
  createdAt: Date;
  target: number | null;
  result: string | null;
};

export type BallDTO = ReturnType<typeof toBallDTO>;

/**
 * The one public shape of a ball, used by both the WebSocket feed and GET /balls,
 * so a client sees exactly the same object whichever way it arrives.
 */
export function toBallDTO(b: BallRecord, nameOf: (playerId: string) => string) {
  const player = (id: string) => ({ id, name: nameOf(id) });
  return {
    type: 'ball' as const,
    seq: b.seq,
    matchId: b.matchId,
    gameId: b.gameId,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    isLegal: b.isLegal,
    striker: player(b.strikerId),
    nonStriker: player(b.nonStrikerId),
    bowler: player(b.bowlerId),
    batRuns: b.batRuns,
    extra: b.extraType ? { type: b.extraType, runs: b.extraRuns } : null,
    totalRuns: b.totalRuns,
    wicket:
      b.isWicket && b.wicketType && b.dismissedId
        ? { type: b.wicketType, playerOut: player(b.dismissedId), creditedToBowler: b.wicketType !== 'RUN_OUT' }
        : null,
    freeHit: b.freeHit,
    score: {
      runs: b.scoreRuns,
      wickets: b.scoreWickets,
      overs: oversText(b.scoreLegalBalls),
      legalBalls: b.scoreLegalBalls,
      runRate: runRate(b.scoreRuns, b.scoreLegalBalls),
      target: b.target,
      required: requiredRuns(b.target, b.scoreRuns),
      rrr: requiredRunRate(b.target, b.scoreRuns, b.scoreLegalBalls),
    },
    events: { overEnd: b.overEnd, inningsEnd: b.inningsEnd, gameEnd: b.gameEnd },
    result: b.gameEnd ? b.result : null,
    /** Chance (0 to 1) after this ball that the side that batted first wins. */
    firstSideWins: firstSideWins({ innings: b.innings, runs: b.scoreRuns, wickets: b.scoreWickets, legalBalls: b.scoreLegalBalls, target: b.target }),
    ts: b.createdAt.toISOString(),
  };
}
