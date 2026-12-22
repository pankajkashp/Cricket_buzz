import { describe, expect, it } from 'vitest';
import { createGame, nextDelivery } from '../../src/cricket/engine';
import { Rng } from '../../src/cricket/rng';
import type { GameState } from '../../src/cricket/types';
import { twoTeams } from '../helpers/teams';

function playFullGame(seed: number): GameState {
  let state = createGame(twoTeams(), seed);
  for (let i = 0; i < 1000 && state.status === 'LIVE'; i += 1) state = nextDelivery(state).state;
  return state;
}

describe('rng', () => {
  it('is deterministic for a seed and restorable from its state', () => {
    const a = new Rng(42);
    const first = [a.next(), a.next()];
    const saved = a.state;
    const next = a.next();
    expect(new Rng(42).next()).toBe(first[0]);
    expect(new Rng(saved).next()).toBe(next);
  });
});

describe('invariants over 200 full simulated games', () => {
  const games = Array.from({ length: 200 }, (_, i) => playFullGame(1000 + i));

  it('every game completes with a result', () => {
    for (const g of games) {
      expect(g.status).toBe('COMPLETED');
      expect(g.result).toMatch(/won by|tied/);
    }
  });

  it('team runs = batter runs + extras, and bowler runs + byes + leg-byes = team runs', () => {
    for (const g of games) {
      for (const inn of g.innings) {
        const batterRuns = Object.values(inn.batters).reduce((s, b) => s + b.runs, 0);
        const extras = inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes;
        expect(batterRuns + extras).toBe(inn.runs);
        const bowlerRuns = Object.values(inn.bowlers).reduce((s, b) => s + b.runs, 0);
        expect(bowlerRuns + inn.extras.byes + inn.extras.legByes).toBe(inn.runs);
      }
    }
  });

  it('legal balls ≤ 120, wickets ≤ 10, no bowler over 24 legal balls, bowler balls sum to team balls', () => {
    for (const g of games) {
      for (const inn of g.innings) {
        expect(inn.legalBalls).toBeLessThanOrEqual(120);
        expect(inn.wickets).toBeLessThanOrEqual(10);
        const bowlerBalls = Object.values(inn.bowlers).map((b) => b.legalBalls);
        expect(Math.max(...bowlerBalls)).toBeLessThanOrEqual(24);
        expect(bowlerBalls.reduce((s, n) => s + n, 0)).toBe(inn.legalBalls);
        const creditedWickets = Object.values(inn.bowlers).reduce((s, b) => s + b.wickets, 0);
        expect(creditedWickets).toBeLessThanOrEqual(inn.wickets);
      }
    }
  });

  it('the chase stops at the target and scores look like T20 (sanity range)', () => {
    const firstInnings = games.map((g) => g.innings[0]!.runs);
    const avg = firstInnings.reduce((s, n) => s + n, 0) / firstInnings.length;
    expect(avg).toBeGreaterThan(120);
    expect(avg).toBeLessThan(220);
    for (const g of games) {
      const [first, second] = g.innings;
      expect(second!.target).toBe(first!.runs + 1);
      // the chasing side can pass the target by at most one delivery's runs (max 7: no-ball + six)
      expect(second!.runs).toBeLessThanOrEqual(second!.target! + 6);
    }
  });
});
