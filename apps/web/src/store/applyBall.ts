import { ballLabel, economy, oversText, strikeRate } from '../../../server/src/cricket/scorecard';
import type { BallDTO, Game, Innings, MatchState, ThisOver } from '../lib/types';

type Batter = Innings['batting'][number];
type Bowler = Innings['bowling'][number];

/** "3.4" overs → 22 legal balls */
const legalBallsOf = (overs: string) => Number(overs.split('.')[0]) * 6 + Number(overs.split('.')[1]);

function batterAfter(b: Batter, ball: BallDTO, onStrikeId: string | null): Batter {
  const next = { ...b, onStrike: b.id === onStrikeId };
  if (b.id === ball.striker.id) {
    next.runs += ball.batRuns;
    next.balls += ball.extra?.type === 'WIDE' ? 0 : 1; // a wide is not a ball faced
    next.fours += ball.batRuns === 4 ? 1 : 0;
    next.sixes += ball.batRuns === 6 ? 1 : 0;
    next.strikeRate = strikeRate(next.runs, next.balls);
  }
  if (b.id === ball.wicket?.playerOut.id) Object.assign(next, { out: true, atCrease: false, onStrike: false });
  return next;
}

function bowlerAfter(b: Bowler, ball: BallDTO): Bowler {
  if (b.id !== ball.bowler.id) return { ...b, current: false };
  const isBye = ball.extra?.type === 'BYE' || ball.extra?.type === 'LEG_BYE';
  const runs = b.runs + (isBye ? 0 : ball.totalRuns); // byes are not the bowler's fault
  const legal = legalBallsOf(b.overs) + (ball.isLegal ? 1 : 0);
  const wickets = b.wickets + (ball.wicket?.creditedToBowler ? 1 : 0);
  return { ...b, runs, wickets, overs: oversText(legal), economy: economy(runs, legal), current: true };
}

/** Who faces the next ball: the batters swap when they ran an odd number, and once more when the over ends. */
function nextStriker(ball: BallDTO): string {
  const { extra, batRuns, events } = ball;
  const run = extra?.type === 'BYE' || extra?.type === 'LEG_BYE' ? extra.runs : batRuns; // 4 and 6 are even: no swap
  const swap = (run % 2 === 1) !== events.overEnd;
  return swap ? ball.nonStriker.id : ball.striker.id;
}

function overAfter(over: ThisOver | null, ball: BallDTO): ThisOver {
  const chip = {
    seq: ball.seq,
    label: ballLabel({
      batRuns: ball.batRuns,
      extraType: ball.extra?.type ?? null,
      extraRuns: ball.extra?.runs ?? 0,
      isWicket: ball.wicket !== null,
    }),
    isWicket: ball.wicket !== null,
    extraType: ball.extra?.type ?? null,
    totalRuns: ball.totalRuns,
  };
  const same = over && over.innings === ball.innings && over.over === ball.over;
  return same
    ? { ...over, runs: over.runs + ball.totalRuns, balls: [...over.balls, chip] }
    : { innings: ball.innings, over: ball.over, runs: ball.totalRuns, balls: [chip] };
}

/**
 * The scoreboard after one more ball, so it moves at once without asking the server.
 * Anything a single ball cannot tell (the next batter, the next innings, a new game) comes from the next
 * GET /state, which we load after such balls (see needsResync).
 */
export function applyBall(state: MatchState, ball: BallDTO): MatchState {
  const { game } = state;
  const inn = game?.innings[ball.innings - 1];
  if (!game || game.id !== ball.gameId || !inn || ball.seq <= state.lastSeq) return state;

  const { score, events } = ball;
  const strikerNext = events.inningsEnd ? null : nextStriker(ball);
  const next: Innings = {
    ...inn,
    runs: score.runs,
    wickets: score.wickets,
    legalBalls: score.legalBalls,
    overs: score.overs,
    runRate: score.runRate,
    required: score.required,
    rrr: events.inningsEnd ? null : score.rrr,
    complete: events.inningsEnd,
    batting: inn.batting.map((b) => batterAfter(b, ball, strikerNext)),
    bowling: inn.bowling.map((b) => bowlerAfter(b, ball)),
    partnership: ball.wicket
      ? { runs: 0, balls: 0 }
      : { runs: inn.partnership.runs + ball.totalRuns, balls: inn.partnership.balls + (ball.extra?.type === 'WIDE' ? 0 : 1) },
  };
  const innings = game.innings.map((i) => (i === inn ? next : i));
  const after: Game = {
    ...game,
    innings,
    thisOver: overAfter(game.thisOver, ball),
    result: ball.result ?? game.result,
    firstSideWins: ball.firstSideWins,
    status: events.gameEnd ? 'COMPLETED' : game.status,
  };
  return { ...state, lastSeq: ball.seq, game: after };
}

/** True after balls whose full effect only the server knows. */
export function needsResync(state: MatchState, ball: BallDTO): boolean {
  const { overEnd, inningsEnd } = ball.events;
  const newOver = state.game?.thisOver?.over !== ball.over; // the open prediction moves on
  const newBowler = !state.game?.innings[ball.innings - 1]?.bowling.some((b) => b.id === ball.bowler.id);
  return overEnd || inningsEnd || ball.wicket !== null || ball.extra !== null || newOver || newBowler || state.game?.id !== ball.gameId;
}
