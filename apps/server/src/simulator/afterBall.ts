import type { LlmProvider } from '../ai/provider';
import { config } from '../config';
import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { getLeaderboard } from '../modules/predictions/leaderboard';
import { toPredictionDTO } from '../modules/predictions/service';
import { settlePredictions } from '../modules/predictions/settle';
import { sendWicketAlert } from '../modules/push/service';
import { summariseInnings } from '../modules/summary/service';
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

/** At boot and after every game: finishes whatever is open. Settle first: scoring reads the balls that the cleanup may delete. */
export async function catchUp(matchId: string, bus: Bus): Promise<void> {
  await settleAndNotify(matchId, bus);
  await summariseInnings(matchId, bus, null); // only finds something after a crash, and then without the AI
  const deleted = await deleteOldBalls(matchId, config.BALL_RETENTION_HOURS);
  if (deleted > 0) logger.info({ deleted }, 'deleted old balls');
}

/**
 * Everything that happens after a ball is committed. The ball goes out first; the rest runs in the
 * background, so slow scoring can delay the leaderboard but never the live feed.
 */
export function connectAfterBall(simulator: SimulatorLoop, bus: Bus, llm: LlmProvider, hasFans: () => boolean): void {
  simulator.on('ball', (ball: BallDTO) => {
    bus.publish(`match:${ball.matchId}`, ball);
    if (ball.wicket) sendWicketAlert(ball).catch((err) => logger.error({ err, seq: ball.seq }, 'wicket alert failed'));
    const { overEnd, inningsEnd, gameEnd } = ball.events;
    if (!overEnd && !inningsEnd) return;
    // The AI is asked only when somebody is watching: the free quota is small, and the template is correct too.
    const summary = inningsEnd ? summariseInnings(ball.matchId, bus, hasFans() ? llm : null) : Promise.resolve();
    const work = settleAndNotify(ball.matchId, bus).then(() => summary);
    work
      .then(() => (gameEnd ? catchUp(ball.matchId, bus) : undefined))
      .catch((err) => logger.error({ err, seq: ball.seq }, 'after-ball work failed; retried after the next over'));
  });
}
