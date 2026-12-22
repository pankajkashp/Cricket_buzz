import { describe, expect, it } from 'vitest';
import { createGame, nextDelivery } from '../../src/cricket/engine';
import type { Outcome } from '../../src/cricket/outcome';
import { predictionWindow, whyNotPredictable } from '../../src/cricket/predictionWindow';
import type { GameState } from '../../src/cricket/types';
import { bucketOf, pointsFor } from '../../src/modules/predictions/scoring';
import { twoTeams } from '../helpers/teams';

const dot: Outcome = { kind: 'RUNS', runs: 0 };
const out: Outcome = { kind: 'WICKET', type: 'BOWLED' };
const after = (outcomes: Outcome[], from: GameState = createGame(twoTeams(), 1)) =>
  outcomes.reduce((state, outcome) => nextDelivery(state, outcome).state, from);
const dots = (n: number) => Array<Outcome>(n).fill(dot);

describe('buckets and points', () => {
  it('bucket edges', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });

  it('exact 10, next bucket 3, far bucket 0', () => {
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect(pointsFor('0-5', '6-10')).toBe(3);
    expect(pointsFor('11+', '6-10')).toBe(3);
    expect(pointsFor('0-5', '11+')).toBe(0);
    expect(pointsFor('11+', '0-5')).toBe(0);
  });
});

describe('whyNotPredictable', () => {
  it('during over 0: over 0 is locked, over 1 is open, over 2 is too far', () => {
    const state = after(dots(3));
    expect(whyNotPredictable(state, 1, 0)).toBe('PREDICTION_LOCKED');
    expect(whyNotPredictable(state, 1, 1)).toBeNull();
    expect(whyNotPredictable(state, 1, 2)).toBe('INVALID_OVER');
  });

  it('between overs the coming over is still open; a wide as its first delivery locks it', () => {
    const between = after(dots(6));
    expect(whyNotPredictable(between, 1, 0)).toBe('PREDICTION_LOCKED');
    expect(whyNotPredictable(between, 1, 1)).toBeNull();
    const afterWide = after([{ kind: 'WIDE', runs: 1 }], between);
    expect(whyNotPredictable(afterWide, 1, 1)).toBe('PREDICTION_LOCKED');
  });

  it('innings 2 over 0 is open during innings 1, its later overs are not', () => {
    const state = after(dots(1));
    expect(whyNotPredictable(state, 2, 0)).toBeNull();
    expect(whyNotPredictable(state, 2, 1)).toBe('INVALID_OVER');
  });

  it('innings 1 is locked once innings 2 has begun; over 0 stays open until its first ball', () => {
    const state = after(Array<Outcome>(10).fill(out));
    expect(whyNotPredictable(state, 1, 5)).toBe('PREDICTION_LOCKED');
    expect(whyNotPredictable(state, 2, 0)).toBeNull();
  });

  it('a fresh game: over 0 is never open', () => {
    expect(whyNotPredictable(createGame(twoTeams(), 1), 1, 0)).toBe('PREDICTION_LOCKED');
  });

  it('out of range → INVALID_OVER; finished game → GAME_NOT_LIVE', () => {
    expect(whyNotPredictable(after(dots(115)), 1, 20)).toBe('INVALID_OVER');
    const done = after([...Array<Outcome>(10).fill(out), { kind: 'RUNS', runs: 1 }]);
    expect(done.status).toBe('COMPLETED');
    expect(whyNotPredictable(done, 2, 1)).toBe('GAME_NOT_LIVE');
  });

  it('the advertised window is always predictable, at every ball of 20 full games', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      let state = createGame(twoTeams(), seed);
      while (state.status === 'LIVE') {
        state = nextDelivery(state).state;
        const open = predictionWindow(state);
        if (open) expect(whyNotPredictable(state, open.innings, open.over)).toBeNull();
      }
    }
  });
});
