import { describe, expect, it } from 'vitest';
import { createGame, currentInnings, nextDelivery } from '../../src/cricket/engine';
import { drawOutcome, outcomesOf } from '../../src/cricket/outcome';
import { Rng } from '../../src/cricket/rng';
import { firstSideWins, turningPoints } from '../../src/cricket/winChance';
import { twoTeams } from '../helpers/teams';

const batting = (runs: number, wickets: number, legalBalls: number) => firstSideWins({ innings: 1, runs, wickets, legalBalls, target: null });
const chasing = (target: number, runs: number, wickets: number, legalBalls: number) =>
  1 - firstSideWins({ innings: 2, runs, wickets, legalBalls, target });

describe('the odds of one ball', () => {
  it('add up to 1 in every phase', () => {
    for (const over of [0, 10, 18]) expect(outcomesOf(over, 71).reduce((sum, o) => sum + o.chance, 0)).toBeCloseTo(1, 10);
  });

  it('give the same average as really bowling 100,000 balls', () => {
    const rng = new Rng(7);
    let runs = 0;
    let wickets = 0;
    for (let i = 0; i < 100_000; i += 1) {
      const o = drawOutcome(rng, 18, 71, false);
      if (o.kind === 'WICKET') wickets += 1;
      else runs += o.kind === 'NO_BALL' ? 1 + o.batRuns : o.runs;
    }
    const expected = outcomesOf(18, 71);
    expect(runs / 100_000).toBeCloseTo(expected.reduce((sum, o) => sum + o.chance * o.runs, 0), 1);
    expect(wickets / 100_000).toBeCloseTo(expected.reduce((sum, o) => sum + o.chance * o.wickets, 0), 2);
  });
});

describe('chance to win', () => {
  it('is certain when the match is decided', () => {
    expect(chasing(150, 150, 9, 119)).toBe(1); // target reached
    expect(chasing(150, 140, 10, 90)).toBe(0); // all out
    expect(chasing(150, 148, 4, 120)).toBe(0); // no ball left
    expect(chasing(150, 149, 4, 120)).toBe(0.5); // a tie
  });

  it('one ball left and one run to win: any scoring ball wins, a dot or a wicket is a tie', () => {
    const [scores, wides] = [outcomesOf(19, 71).filter((o) => o.runs > 0 && o.balls === 1), outcomesOf(19, 71).filter((o) => o.balls === 0)];
    const wins = [...scores, ...wides].reduce((sum, o) => sum + o.chance, 0);
    expect(chasing(150, 149, 4, 119)).toBeCloseTo(wins + (1 - wins) / 2, 2);
  });

  it('goes up with runs, and down with wickets and balls that are gone', () => {
    expect(chasing(160, 90, 3, 60)).toBeGreaterThan(chasing(160, 80, 3, 60));
    expect(chasing(160, 80, 3, 60)).toBeGreaterThan(chasing(160, 80, 6, 60));
    expect(chasing(160, 80, 3, 60)).toBeGreaterThan(chasing(160, 80, 3, 72));
    expect(batting(100, 2, 60)).toBeGreaterThan(batting(60, 2, 60));
    expect(batting(80, 2, 60)).toBeGreaterThan(batting(80, 7, 60));
  });

  it('does not jump when the innings change', () => {
    expect(batting(163, 6, 120)).toBeCloseTo(1 - chasing(164, 0, 0, 0), 3);
  });

  it('is honest over 600 whole games: a side that is given 70 to 90% wins about that often', () => {
    const said: number[] = [];
    const won: number[] = [];
    for (let seed = 1; seed <= 600; seed += 1) {
      let state = createGame(twoTeams(), seed);
      const chances: number[] = [];
      while (state.status === 'LIVE') {
        const inn = currentInnings(state);
        if (inn.legalBalls % 30 === 0 && !inn.overStarted) chances.push(firstSideWins({ ...inn, innings: inn.number }));
        state = nextDelivery(state).state;
      }
      const end = currentInnings(state);
      const result = firstSideWins({ ...end, innings: 2 });
      for (const p of chances) {
        // Look at it from the side of the favourite.
        const [favourite, didWin] = p >= 0.5 ? [p, result] : [1 - p, 1 - result];
        if (favourite < 0.7 || favourite > 0.9) continue;
        said.push(favourite);
        won.push(didWin);
      }
    }
    const mean = (list: number[]) => list.reduce((sum, x) => sum + x, 0) / list.length;
    expect(said.length).toBeGreaterThan(500);
    expect(Math.abs(mean(said) - mean(won))).toBeLessThan(0.05);
  });
});

it('turning points: the biggest moves first, up or down', () => {
  const balls = [0.52, 0.7, 0.68, 0.4, 0.45].map((chance, seq) => ({ seq, firstSideWins: chance }));
  expect(turningPoints(balls, 2).map((b) => [b.seq, Math.round(b.change * 100)])).toEqual([[3, -28], [1, 18]]);
  expect(turningPoints([{ firstSideWins: 0.52 }], 3)).toEqual([]); // too small to be a turn
});
