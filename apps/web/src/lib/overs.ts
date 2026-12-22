import type { BallDTO } from './types';

export type Over = { key: string; innings: number; over: number; runs: number; balls: BallDTO[] };

/** True for the very first ball of an innings: nothing was scored or bowled before it. */
const opensInnings = (b: BallDTO) => b.score.runs === b.totalRuns && b.score.legalBalls === (b.isLegal ? 1 : 0);

/** The finished overs of this game, newest first. The oldest over is left out if its first balls are not loaded. */
export function finishedOvers(balls: BallDTO[]): Over[] {
  const ours = balls.filter((b) => b.gameId === balls.at(-1)!.gameId);
  const overs: Over[] = [];
  for (const b of ours) {
    let over = overs.at(-1);
    if (over?.innings !== b.innings || over.over !== b.over) {
      over = { key: `${b.innings}-${b.over}`, innings: b.innings, over: b.over, runs: 0, balls: [] };
      overs.push(over);
    }
    over.runs += b.totalRuns;
    over.balls.push(b);
  }
  if (ours[0] && !opensInnings(ours[0])) overs.shift();
  return overs.filter((o) => o.balls.at(-1)!.events.overEnd || o.balls.at(-1)!.events.inningsEnd).reverse();
}
