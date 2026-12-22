import { describe, expect, it } from 'vitest';
import { createGame, currentInnings, nextDelivery } from '../../src/cricket/engine';
import type { Outcome } from '../../src/cricket/outcome';
import type { GameState } from '../../src/cricket/types';
import { twoTeams } from '../helpers/teams';

const dot: Outcome = { kind: 'RUNS', runs: 0 };
const run = (runs: 0 | 1 | 2 | 3 | 4 | 6): Outcome => ({ kind: 'RUNS', runs });

/** Bowl a list of forced outcomes and return the final state and every delivery. */
function bowl(state: GameState, outcomes: Outcome[]) {
  const deliveries = [];
  for (const o of outcomes) {
    const r = nextDelivery(state, o);
    state = r.state;
    deliveries.push(r.delivery);
  }
  return { state, deliveries };
}

describe('legal and illegal deliveries', () => {
  it('an over ends only on the 6th legal ball; wides and no-balls do not count', () => {
    const game = createGame(twoTeams(), 1);
    const { state, deliveries } = bowl(game, [
      dot, { kind: 'WIDE', runs: 1 }, dot, { kind: 'NO_BALL', batRuns: 0 }, dot, dot, dot, dot,
    ]);
    expect(deliveries.map((d) => d.isLegal)).toEqual([true, false, true, false, true, true, true, true]);
    expect(deliveries.map((d) => d.events.overEnd)).toEqual([false, false, false, false, false, false, false, true]);
    expect(deliveries.map((d) => d.ballInOver)).toEqual([1, 1, 2, 2, 3, 4, 5, 6]);
    expect(currentInnings(state).legalBalls).toBe(6);
    expect(currentInnings(state).runs).toBe(2);
  });

  it('wide: 1 run to extras and the bowler, not a ball faced, no strike change', () => {
    const game = createGame(twoTeams(), 2);
    const striker = currentInnings(game).striker;
    const { state, deliveries } = bowl(game, [{ kind: 'WIDE', runs: 1 }]);
    const inn = currentInnings(state);
    expect(deliveries[0]).toMatchObject({ batRuns: 0, extra: { type: 'WIDE', runs: 1 }, totalRuns: 1, isLegal: false });
    expect(inn.batters[striker]!.balls).toBe(0);
    expect(inn.extras.wides).toBe(1);
    expect(inn.bowlers[deliveries[0]!.bowlerId]!.runs).toBe(1);
    expect(inn.striker).toBe(striker);
  });

  it('no-ball: 1 penalty + bat runs to the batter, ball faced, next ball is a free hit', () => {
    const game = createGame(twoTeams(), 3);
    const striker = currentInnings(game).striker;
    const { state, deliveries } = bowl(game, [{ kind: 'NO_BALL', batRuns: 4 }]);
    const inn = currentInnings(state);
    expect(deliveries[0]).toMatchObject({ batRuns: 4, extra: { type: 'NO_BALL', runs: 1 }, totalRuns: 5, isLegal: false });
    expect(inn.batters[striker]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(inn.bowlers[deliveries[0]!.bowlerId]!.runs).toBe(5);
    expect(state.freeHit).toBe(true);
  });

  it('free hit: only a run out can dismiss; it carries over a wide and ends after a legal ball', () => {
    let state = bowl(createGame(twoTeams(), 4), [{ kind: 'NO_BALL', batRuns: 0 }]).state;
    expect(state.freeHit).toBe(true);
    state = bowl(state, [{ kind: 'WIDE', runs: 1 }]).state;
    expect(state.freeHit).toBe(true);
    const r = bowl(state, [{ kind: 'WICKET', type: 'RUN_OUT' }]);
    expect(r.deliveries[0]!.freeHit).toBe(true);
    expect(r.deliveries[0]!.wicket?.type).toBe('RUN_OUT');
    expect(r.state.freeHit).toBe(false);
  });

  it('a drawn wicket on a free hit (not run out) never dismisses the batter', () => {
    let state = bowl(createGame(twoTeams(), 5), [{ kind: 'NO_BALL', batRuns: 0 }]).state;
    for (let i = 0; i < 300; i += 1) {
      // random draws: any dismissal on a free-hit ball must be a run out
      const r = nextDelivery(state);
      if (r.delivery.freeHit && r.delivery.wicket) expect(r.delivery.wicket.type).toBe('RUN_OUT');
      state = r.state;
      if (state.status === 'COMPLETED') break;
    }
  });

  it('byes and leg-byes are legal, go to the team, not the batter or the bowler', () => {
    const game = createGame(twoTeams(), 6);
    const striker = currentInnings(game).striker;
    const { state, deliveries } = bowl(game, [{ kind: 'LEG_BYE', runs: 2 }, { kind: 'BYE', runs: 4 }]);
    const inn = currentInnings(state);
    expect(deliveries.every((d) => d.isLegal)).toBe(true);
    expect(inn.runs).toBe(6);
    expect(inn.batters[striker]).toMatchObject({ runs: 0, balls: 2 });
    expect(inn.bowlers[deliveries[0]!.bowlerId]!.runs).toBe(0);
    expect(inn.extras).toMatchObject({ legByes: 2, byes: 4 });
  });
});

describe('strike rotation', () => {
  it('odd runs swap the strike, even runs and boundaries do not', () => {
    const game = createGame(twoTeams(), 7);
    const { striker, nonStriker } = currentInnings(game);
    expect(currentInnings(bowl(game, [run(1)]).state).striker).toBe(nonStriker);
    expect(currentInnings(bowl(game, [run(3)]).state).striker).toBe(nonStriker);
    expect(currentInnings(bowl(game, [run(2)]).state).striker).toBe(striker);
    expect(currentInnings(bowl(game, [run(4)]).state).striker).toBe(striker);
    expect(currentInnings(bowl(game, [{ kind: 'LEG_BYE', runs: 1 }]).state).striker).toBe(nonStriker);
  });

  it('the strike changes at the end of an over', () => {
    const game = createGame(twoTeams(), 8);
    const { striker, nonStriker } = currentInnings(game);
    expect(currentInnings(bowl(game, [dot, dot, dot, dot, dot, dot]).state).striker).toBe(nonStriker);
    // a single off the last ball swaps twice: the same batter keeps the strike
    expect(currentInnings(bowl(game, [dot, dot, dot, dot, dot, run(1)]).state).striker).toBe(striker);
  });
});

describe('wickets', () => {
  it('bowled is credited to the bowler; the next batter in order comes in on strike', () => {
    const game = createGame(twoTeams(), 9);
    const out = currentInnings(game).striker;
    const { state, deliveries } = bowl(game, [{ kind: 'WICKET', type: 'BOWLED' }]);
    const inn = currentInnings(state);
    expect(deliveries[0]!.wicket).toEqual({ type: 'BOWLED', playerOutId: out, creditedToBowler: true });
    expect(inn.batters[out]).toMatchObject({ out: true, balls: 1 });
    expect(inn.batters[out]!.dismissal).toMatch(/^b /);
    expect(inn.battedOrder).toHaveLength(3);
    expect(inn.striker).toBe(inn.battedOrder[2]);
    expect(inn.bowlers[deliveries[0]!.bowlerId]!.wickets).toBe(1);
    expect(inn.fallOfWickets).toEqual([{ wicket: 1, runs: 0, legalBalls: 1, playerId: out }]);
  });

  it('a run out is not credited to the bowler', () => {
    const { state, deliveries } = bowl(createGame(twoTeams(), 10), [{ kind: 'WICKET', type: 'RUN_OUT' }]);
    expect(deliveries[0]!.wicket!.creditedToBowler).toBe(false);
    expect(currentInnings(state).bowlers[deliveries[0]!.bowlerId]!.wickets).toBe(0);
    expect(currentInnings(state).wickets).toBe(1);
  });

  it('10 wickets end the innings and set the target', () => {
    const { state, deliveries } = bowl(createGame(twoTeams(), 11), [run(4), ...Array(10).fill({ kind: 'WICKET', type: 'CAUGHT' })]);
    expect(deliveries.at(-1)!.events.inningsEnd).toBe(true);
    expect(state.innings).toHaveLength(2);
    expect(state.innings[1]!.target).toBe(5);
    expect(state.innings[0]!.complete).toBe(true);
  });
});

describe('bowling rotation', () => {
  it('no bowler bowls two overs in a row and nobody bowls more than 4 overs', () => {
    let state = createGame(twoTeams(), 12);
    const overBowlers: string[] = [];
    for (let i = 0; i < 120; i += 1) {
      const r = nextDelivery(state, dot);
      if (r.delivery.events.overEnd) overBowlers.push(r.delivery.bowlerId);
      state = r.state;
    }
    expect(overBowlers).toHaveLength(20);
    for (let i = 1; i < overBowlers.length; i += 1) expect(overBowlers[i]).not.toBe(overBowlers[i - 1]);
    const counts = new Map<string, number>();
    for (const b of overBowlers) counts.set(b, (counts.get(b) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(4);
  });
});

describe('innings and match end', () => {
  it('120 legal balls end innings 1; maidens are counted', () => {
    const { state, deliveries } = bowl(createGame(twoTeams(), 13), Array(120).fill(dot));
    expect(deliveries.at(-1)!.events).toMatchObject({ overEnd: true, inningsEnd: true, gameEnd: false });
    const maidens = Object.values(state.innings[0]!.bowlers).reduce((s, b) => s + b.maidens, 0);
    expect(maidens).toBe(20);
    expect(state.innings[1]).toMatchObject({ number: 2, target: 1, runs: 0 });
  });

  it('the chase ends the moment the target is reached: "won by N wickets"', () => {
    let { state } = bowl(createGame(twoTeams(), 14), [run(6), ...Array(10).fill({ kind: 'WICKET', type: 'LBW' })]);
    const r = bowl(state, [run(4), run(2), run(1)]); // target 7: 4, 2, then 1 reaches it
    state = r.state;
    expect(r.deliveries.at(-1)!.events).toMatchObject({ inningsEnd: true, gameEnd: true });
    expect(state.status).toBe('COMPLETED');
    expect(state.result).toMatch(/won by 10 wickets$/);
  });

  it('defending side wins by runs; equal scores are a tie', () => {
    const first = bowl(createGame(twoTeams(), 15), [run(6), ...Array(10).fill({ kind: 'WICKET', type: 'BOWLED' })]).state;
    const lost = bowl(first, [run(2), ...Array(10).fill({ kind: 'WICKET', type: 'BOWLED' })]).state;
    expect(lost.result).toMatch(/won by 4 runs$/);
    const tied = bowl(first, [run(6), ...Array(10).fill({ kind: 'WICKET', type: 'BOWLED' })]);
    // 6 off the first ball = target 7 not reached, then all out on 6
    expect(tied.state.result).toBe('Match tied');
  });

  it('a completed game refuses another delivery', () => {
    const done = bowl(createGame(twoTeams(), 16), [...Array(10).fill({ kind: 'WICKET', type: 'BOWLED' }), run(1)]).state;
    expect(done.status).toBe('COMPLETED');
    expect(() => nextDelivery(done)).toThrow(/completed/);
  });

  it('is pure: the input state is never modified', () => {
    const game = createGame(twoTeams(), 17);
    const before = JSON.stringify(game);
    nextDelivery(game);
    expect(JSON.stringify(game)).toBe(before);
  });
});
