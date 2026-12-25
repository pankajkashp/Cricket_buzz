import { describe, expect, it } from 'vitest';
import { overOf, percents, sidesOf, swingLine } from '../src/lib/swing';
import type { BallDTO, Game, Swing } from '../src/lib/types';

const point = (seq: number) => ({ seq, innings: 1, legalBalls: seq, firstSideWins: 0.6 });
const ball = (seq: number, gameId = 'g') => ({ seq, gameId, innings: 1, firstSideWins: 0.7, score: { legalBalls: seq } }) as BallDTO;
const swing: Swing = { gameId: 'g', points: [point(1), point(2)], moments: [] };

describe('the line of the match', () => {
  it('goes on with the live balls, each one once', () => {
    expect(swingLine(swing, [ball(2), ball(3), ball(4)], 'g').map((p) => p.seq)).toEqual([1, 2, 3, 4]);
  });
  it('starts new with a new game', () => {
    expect(swingLine(swing, [ball(3), ball(4, 'new')], 'new').map((p) => p.seq)).toEqual([4]);
    expect(swingLine(undefined, [], 'g')).toEqual([]);
  });
  it('puts the second innings after over 20', () => {
    expect(overOf({ innings: 1, legalBalls: 120 })).toBe(20);
    expect(overOf({ innings: 2, legalBalls: 9 })).toBe(21.5);
  });
});

it('percents add up to 100 and never claim that it is over', () => {
  expect([percents(0.625), percents(0.999), percents(0)]).toEqual([[63, 37], [99, 1], [1, 99]]);
});

it('the first side is the one that batted first', () => {
  const game = { battingFirstId: 'b', teams: [{ id: 'a' }, { id: 'b' }] } as Game;
  expect(sidesOf(game).map((t) => t.id)).toEqual(['b', 'a']);
});
