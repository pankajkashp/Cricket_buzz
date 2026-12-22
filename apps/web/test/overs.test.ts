import { expect, it } from 'vitest';
import { finishedOvers } from '../src/lib/overs';
import type { BallDTO } from '../src/lib/types';

const ball = (seq: number, innings: number, over: number, end = false, gameId = 'g', runs = 2 * seq) =>
  ({
    seq,
    isLegal: true,
    score: { runs, legalBalls: runs / 2 },
    innings,
    over,
    gameId,
    totalRuns: 2,
    events: { overEnd: end, inningsEnd: false, gameEnd: false },
  }) as BallDTO;

it('groups the balls of this game into finished overs, newest first', () => {
  const balls = [
    ball(1, 2, 19, true, 'old game'),
    ball(2, 1, 0, false, 'g', 2), // the first ball of the game
    ball(3, 1, 0, true),
    ball(4, 1, 1, true),
    ball(5, 1, 2), // still being bowled
  ];
  expect(finishedOvers(balls).map((o) => [o.over, o.runs])).toEqual([
    [1, 2],
    [0, 4],
  ]);
});

it('leaves out the oldest over when its first balls are not loaded', () => {
  expect(finishedOvers([ball(50, 1, 7, true), ball(51, 1, 8, true)]).map((o) => o.over)).toEqual([8]);
  expect(finishedOvers([])).toEqual([]);
});
