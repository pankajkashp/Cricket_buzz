import { BALLS_PER_OVER, currentInnings, playerOf } from '../../cricket/engine';
import { predictionWindow } from '../../cricket/predictionWindow';
import { economy, oversText, requiredRunRate, requiredRuns, runRate, strikeRate } from '../../cricket/scorecard';
import type { GameState, InningsState } from '../../cricket/types';
import { firstSideWins } from '../../cricket/winChance';

/** Turns one innings of the engine snapshot into display-ready cards (names, overs text, rates). */
function inningsView(state: GameState, inn: InningsState) {
  const name = (id: string) => playerOf(state, id).name;
  return {
    number: inn.number,
    battingTeamId: inn.battingTeamId,
    bowlingTeamId: inn.bowlingTeamId,
    runs: inn.runs,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    overs: oversText(inn.legalBalls),
    runRate: runRate(inn.runs, inn.legalBalls),
    target: inn.target,
    required: requiredRuns(inn.target, inn.runs),
    rrr: inn.complete ? null : requiredRunRate(inn.target, inn.runs, inn.legalBalls),
    extras: inn.extras,
    complete: inn.complete,
    batting: inn.battedOrder.map((id) => {
      const b = inn.batters[id]!;
      return {
        id,
        name: name(id),
        ...b,
        strikeRate: strikeRate(b.runs, b.balls),
        atCrease: !b.out && !inn.complete && (id === inn.striker || id === inn.nonStriker),
        onStrike: !inn.complete && id === inn.striker,
      };
    }),
    bowling: Object.entries(inn.bowlers).map(([id, b]) => ({
      id,
      name: name(id),
      overs: oversText(b.legalBalls),
      maidens: b.maidens,
      runs: b.runs,
      wickets: b.wickets,
      economy: economy(b.runs, b.legalBalls),
      current: !inn.complete && id === inn.bowler,
    })),
    fallOfWickets: inn.fallOfWickets.map((f) => ({ ...f, overs: oversText(f.legalBalls), name: name(f.playerId) })),
    partnership: inn.partnership,
  };
}

/** Which over the "this over" chip strip shows: the one in progress, else the one just finished. */
export function displayOver(state: GameState): { innings: number; over: number } | null {
  const inn = currentInnings(state);
  if (inn.overStarted) return { innings: inn.number, over: Math.floor(inn.legalBalls / BALLS_PER_OVER) };
  if (inn.legalBalls > 0) return { innings: inn.number, over: inn.legalBalls / BALLS_PER_OVER - 1 };
  const previous = state.innings[inn.number - 2];
  if (previous && previous.legalBalls > 0) {
    return { innings: previous.number, over: Math.ceil(previous.legalBalls / BALLS_PER_OVER) - 1 };
  }
  return null;
}

export function scorecardView(state: GameState) {
  const now = currentInnings(state);
  return {
    status: state.status,
    result: state.result,
    battingFirstId: state.battingFirstId,
    currentInnings: now.number,
    freeHit: state.freeHit,
    innings: state.innings.map((inn) => inningsView(state, inn)),
    predictionWindow: predictionWindow(state),
    firstSideWins: firstSideWins({ ...now, innings: now.number }),
  };
}
