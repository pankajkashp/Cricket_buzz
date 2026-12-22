import { BALLS_PER_OVER, OVERS_PER_INNINGS, currentInnings } from './engine';
import type { GameState } from './types';

/**
 * The next over a fan can predict (docs/DECISIONS.md, 3), or null when nothing is open.
 * - The current over is open only while its first delivery has not been bowled.
 *   Innings 1 over 0 is never open: a new game's first ball follows straight away.
 * - Otherwise the next over in this innings is open.
 * - In the last over of innings 1, innings 2 over 0 is open.
 */
export function predictionWindow(state: GameState): { innings: 1 | 2; over: number } | null {
  if (state.status === 'COMPLETED') return null;
  const inn = currentInnings(state);
  const over = Math.floor(inn.legalBalls / BALLS_PER_OVER);
  const freshFirstOver = inn.number === 1 && over === 0;
  if (!inn.overStarted && !freshFirstOver) return { innings: inn.number, over };
  if (over + 1 < OVERS_PER_INNINGS) return { innings: inn.number, over: over + 1 };
  return inn.number === 1 ? { innings: 2, over: 0 } : null;
}

export type NotPredictable = 'GAME_NOT_LIVE' | 'PREDICTION_LOCKED' | 'INVALID_OVER';

/**
 * Can this over be predicted right now? Returns null when yes, otherwise the reason (docs/DECISIONS.md, 3).
 * Open: overs of the current innings that have not started, up to one after the current over,
 * and innings 2 over 0 during innings 1. "Started" = its first delivery is stored, even a wide.
 */
export function whyNotPredictable(state: GameState, innings: 1 | 2, over: number): NotPredictable | null {
  if (state.status === 'COMPLETED') return 'GAME_NOT_LIVE';
  if (over < 0 || over >= OVERS_PER_INNINGS) return 'INVALID_OVER';
  const inn = currentInnings(state);
  if (innings < inn.number) return 'PREDICTION_LOCKED';
  if (innings > inn.number) return over === 0 ? null : 'INVALID_OVER';

  const currentOver = Math.floor(inn.legalBalls / BALLS_PER_OVER);
  if (over < currentOver) return 'PREDICTION_LOCKED';
  if (over === currentOver) {
    const freshFirstOver = inn.number === 1 && over === 0;
    return inn.overStarted || freshFirstOver ? 'PREDICTION_LOCKED' : null;
  }
  return over === currentOver + 1 ? null : 'INVALID_OVER';
}
