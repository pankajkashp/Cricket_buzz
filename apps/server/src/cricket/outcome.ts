import type { Rng } from './rng';
import type { WicketType } from './types';

/** What the bowler and batter "did" on one delivery, before any scoring rules are applied. */
export type Outcome =
  | { kind: 'RUNS'; runs: 0 | 1 | 2 | 3 | 4 | 6 }
  | { kind: 'WICKET'; type: WicketType }
  | { kind: 'WIDE'; runs: 1 | 5 } // 5 = wide that runs away to the boundary
  | { kind: 'NO_BALL'; batRuns: 0 | 1 | 2 | 4 | 6 }
  | { kind: 'BYE' | 'LEG_BYE'; runs: 1 | 2 | 4 };

type Key = 'dot' | 'one' | 'two' | 'three' | 'four' | 'six' | 'wicket' | 'wide' | 'noBall' | 'bye' | 'legBye';

/** Base weights per 100 deliveries for each phase of a T20 innings (roughly real-world shaped). */
const PHASE_WEIGHTS: Record<'powerplay' | 'middle' | 'death', Record<Key, number>> = {
  powerplay: { dot: 42, one: 26, two: 6, three: 1, four: 13, six: 4, wicket: 4, wide: 3, noBall: 0.6, bye: 0.4, legBye: 1 },
  middle: { dot: 36, one: 36, two: 8, three: 1, four: 8, six: 4, wicket: 4, wide: 2, noBall: 0.5, bye: 0.5, legBye: 1 },
  death: { dot: 30, one: 30, two: 9, three: 1, four: 12, six: 9, wicket: 6.5, wide: 3, noBall: 1, bye: 0.5, legBye: 1 },
};

const NO_BALL_RUNS = { zero: 0, one: 1, two: 2, four: 4, six: 6 } as const;

export function phaseOf(over: number): 'powerplay' | 'middle' | 'death' {
  if (over <= 5) return 'powerplay';
  if (over <= 14) return 'middle';
  return 'death';
}

/**
 * Draws one outcome. A weaker bowler (low bowlingRating) concedes more boundaries and takes fewer wickets.
 * On a free hit, a dismissal other than run out is impossible, so a drawn wicket becomes a dot ball.
 */
export function drawOutcome(rng: Rng, over: number, bowlingRating: number, freeHit: boolean): Outcome {
  const base = PHASE_WEIGHTS[phaseOf(over)];
  const weakness = Math.max(0, 85 - bowlingRating) / 100; // 0 for the best bowlers, ~0.85 for part-timers
  const weights = { ...base, four: base.four * (1 + weakness), six: base.six * (1 + weakness), wicket: base.wicket * (1 - weakness / 2) };

  switch (rng.weighted(weights)) {
    case 'dot':
      return { kind: 'RUNS', runs: 0 };
    case 'one':
      return { kind: 'RUNS', runs: 1 };
    case 'two':
      return { kind: 'RUNS', runs: 2 };
    case 'three':
      return { kind: 'RUNS', runs: 3 };
    case 'four':
      return { kind: 'RUNS', runs: 4 };
    case 'six':
      return { kind: 'RUNS', runs: 6 };
    case 'wide':
      return { kind: 'WIDE', runs: rng.next() < 0.06 ? 5 : 1 };
    case 'noBall': {
      const pick = rng.weighted({ zero: 50, one: 25, two: 5, four: 12, six: 8 });
      return { kind: 'NO_BALL', batRuns: NO_BALL_RUNS[pick] };
    }
    case 'bye':
    case 'legBye': {
      const runs = rng.weighted({ one: 75, two: 10, four: 15 });
      const kind = rng.next() < 0.3 ? 'BYE' : 'LEG_BYE';
      return { kind, runs: runs === 'one' ? 1 : runs === 'two' ? 2 : 4 };
    }
    case 'wicket': {
      const type = rng.weighted({ CAUGHT: 55, BOWLED: 20, LBW: 15, RUN_OUT: 6, STUMPED: 4 });
      if (freeHit && type !== 'RUN_OUT') return { kind: 'RUNS', runs: 0 };
      return { kind: 'WICKET', type };
    }
  }
}
