import { BALLS_PER_OVER, OVERS_PER_INNINGS, currentInnings } from './engine';
import type { GameState } from './types';

/**
 * The next over a fan can predict (PLAN.md §16.3), or null when nothing is open.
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
