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

// What happens inside a wide, a no-ball or a bye. Per 100 of each.
const WIDE_TO_BOUNDARY = 0.06;
const NO_BALL_WEIGHTS = { zero: 50, one: 25, two: 5, four: 12, six: 8 };
const BYE_WEIGHTS = { one: 75, two: 10, four: 15 };
const NO_BALL_RUNS = { zero: 0, one: 1, two: 2, four: 4, six: 6 } as const;

function phaseOf(over: number): 'powerplay' | 'middle' | 'death' {
  if (over <= 5) return 'powerplay';
  if (over <= 14) return 'middle';
  return 'death';
}

function weightsFor(over: number, bowlingRating: number): Record<Key, number> {
  const base = PHASE_WEIGHTS[phaseOf(over)];
  const weakness = Math.max(0, 85 - bowlingRating) / 100; // 0 for the best bowlers, ~0.85 for part-timers
  return { ...base, four: base.four * (1 + weakness), six: base.six * (1 + weakness), wicket: base.wicket * (1 - weakness / 2) };
}

/** Everything one ball can do to the score, with its chance. The same odds as drawOutcome, for calculating instead of drawing. */
export function outcomesOf(over: number, bowlingRating: number): { runs: number; balls: 0 | 1; wickets: 0 | 1; chance: number }[] {
  const w = weightsFor(over, bowlingRating);
  const total = Object.values(w).reduce((sum, x) => sum + x, 0);
  const byes = w.bye + w.legBye;
  const legal = (runs: number, weight: number) => ({ runs, balls: 1 as const, wickets: 0 as const, chance: weight / total });
  const again = (runs: number, weight: number) => ({ runs, balls: 0 as const, wickets: 0 as const, chance: weight / total });
  return [
    { runs: 0, balls: 1, wickets: 1, chance: w.wicket / total },
    legal(0, w.dot),
    legal(1, w.one + (byes * BYE_WEIGHTS.one) / 100),
    legal(2, w.two + (byes * BYE_WEIGHTS.two) / 100),
    legal(3, w.three),
    legal(4, w.four + (byes * BYE_WEIGHTS.four) / 100),
    legal(6, w.six),
    again(1, w.wide * (1 - WIDE_TO_BOUNDARY)),
    again(5, w.wide * WIDE_TO_BOUNDARY),
    ...Object.entries(NO_BALL_WEIGHTS).map(([key, x]) => again(1 + NO_BALL_RUNS[key as keyof typeof NO_BALL_RUNS], (w.noBall * x) / 100)),
  ];
}

/**
 * Draws one outcome. A weaker bowler (low bowlingRating) concedes more boundaries and takes fewer wickets.
 * On a free hit, a dismissal other than run out is impossible, so a drawn wicket becomes a dot ball.
 */
export function drawOutcome(rng: Rng, over: number, bowlingRating: number, freeHit: boolean): Outcome {
  switch (rng.weighted(weightsFor(over, bowlingRating))) {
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
      return { kind: 'WIDE', runs: rng.next() < WIDE_TO_BOUNDARY ? 5 : 1 };
    case 'noBall': {
      const pick = rng.weighted(NO_BALL_WEIGHTS);
      return { kind: 'NO_BALL', batRuns: NO_BALL_RUNS[pick] };
    }
    case 'bye':
    case 'legBye': {
      const runs = rng.weighted(BYE_WEIGHTS);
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
