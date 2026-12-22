import { config } from '../config';
import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { getLeaderboard } from '../modules/predictions/leaderboard';
import { toPredictionDTO } from '../modules/predictions/service';
import { settlePredictions } from '../modules/predictions/settle';
import type { Bus } from '../realtime/bus';
import { deleteOldBalls } from './cleanup';
import type { SimulatorLoop } from './loop';

/** Settles predictions, then tells each fan their result and everyone the new leaderboard. */
async function settleAndNotify(matchId: string, bus: Bus): Promise<void> {
  const settled = await settlePredictions(matchId);
  if (settled.length === 0) return;
  for (const p of settled) bus.publish(`user:${p.userId}`, { type: 'prediction_scored', ...toPredictionDTO(p) });
  const { leaderboard } = await getLeaderboard(matchId);
  bus.publish(`match:${matchId}`, { type: 'leaderboard', top: leaderboard, updatedAt: new Date().toISOString() });
}

/** Settle first: scoring reads the balls that the cleanup may delete. */
export async function catchUp(matchId: string, bus: Bus): Promise<void> {
  await settleAndNotify(matchId, bus);
  const deleted = await deleteOldBalls(matchId, config.BALL_RETENTION_HOURS);
  if (deleted > 0) logger.info({ deleted }, 'deleted old balls');
}

/**
 * Everything that happens after a ball is committed. The ball goes out first; the rest runs in the
 * background, so slow scoring can delay the leaderboard but never the live feed.
 */
export function connectAfterBall(simulator: SimulatorLoop, bus: Bus): void {
  simulator.on('ball', (ball: BallDTO) => {
    bus.publish(`match:${ball.matchId}`, ball);
    const { overEnd, inningsEnd, gameEnd } = ball.events;
    if (!overEnd && !inningsEnd) return;
    const work = gameEnd ? catchUp(ball.matchId, bus) : settleAndNotify(ball.matchId, bus);
    work.catch((err) => logger.error({ err, seq: ball.seq }, 'after-ball work failed; retried after the next over'));
  });
}
