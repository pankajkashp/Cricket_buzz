import { describe, expect, it } from 'vitest';
import { toBallDTO } from '../../server/src/cricket/ballDto';
import { createGame, nextDelivery, playerOf } from '../../server/src/cricket/engine';
import type { GameState, TeamRef } from '../../server/src/cricket/types';
import { scorecardView } from '../../server/src/modules/matches/scorecardView';
import type { BallDTO, MatchState } from '../src/lib/types';
import { applyBall, needsResync } from '../src/store/applyBall';

const team = (id: string): TeamRef => ({
  id,
  name: id,
  shortName: id,
  players: Array.from({ length: 11 }, (_, i) => ({ id: `${id}${i}`, name: `${id} ${i}`, battingOrder: i + 1, bowlingRating: i < 5 ? 0 : 70 })),
});

/** What GET /state would answer for this engine state. */
function snapshot(state: GameState, lastSeq: number, thisOver: NonNullable<MatchState['game']>['thisOver']): MatchState {
  return { matchId: 'demo', status: 'LIVE', lastSeq, game: { id: 'g', number: 1, teams: [], ...scorecardView(state), thisOver } };
}

function bowl(state: GameState, seq: number): { state: GameState; ball: BallDTO } {
  const { state: next, delivery: d } = nextDelivery(state);
  const ball = toBallDTO(
    {
      ...d,
      matchId: 'demo',
      seq,
      gameId: 'g',
      extraType: d.extra?.type ?? null,
      extraRuns: d.extra?.runs ?? 0,
      isWicket: d.wicket !== null,
      wicketType: d.wicket?.type ?? null,
      dismissedId: d.wicket?.playerOutId ?? null,
      scoreRuns: d.score.runs,
      scoreWickets: d.score.wickets,
      scoreLegalBalls: d.score.legalBalls,
      overEnd: d.events.overEnd,
      inningsEnd: d.events.inningsEnd,
      gameEnd: d.events.gameEnd,
      createdAt: new Date(0),
    },
    (id) => playerOf(next, id).name,
  );
  return { state: next, ball };
}

describe('applyBall', () => {
  it('over 20 whole games the browser shows exactly what the server calculates', () => {
    let compared = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      let engine = createGame([team('a'), team('b')], seed);
      let shown = snapshot(engine, 0, null);
      for (let seq = 1; engine.status === 'LIVE'; seq += 1) {
        const before = shown;
        const { state, ball } = bowl(engine, seq);
        engine = state;
        shown = applyBall(before, ball);
        const truth = scorecardView(engine).innings[ball.innings - 1]!;
        const mine = shown.game!.innings[ball.innings - 1]!;

        // Always right at once, even on a wicket or at the end of an over:
        const { runs, wickets, overs, runRate, required, rrr, partnership } = truth;
        expect(mine).toMatchObject({ runs, wickets, overs, runRate, required, rrr, partnership });
        expect(shown.game!.firstSideWins).toBe(scorecardView(engine).firstSideWins);
        if (needsResync(before, ball)) {
          shown = snapshot(engine, seq, shown.game!.thisOver); // the page now loads GET /state
        } else {
          expect(mine).toEqual(truth);
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(2000);
  });

  it('ignores a ball it already has and a ball of another game', () => {
    const engine = createGame([team('a'), team('b')], 1);
    const { ball } = bowl(engine, 1);
    const state = snapshot(engine, 0, null);
    const after = applyBall(state, ball);
    expect(applyBall(after, ball)).toBe(after);
    expect(applyBall(state, { ...ball, gameId: 'other' })).toBe(state);
  });

  it('this over: chips add up, and a new over starts empty', () => {
    let engine = createGame([team('a'), team('b')], 3);
    let shown = snapshot(engine, 0, null);
    let over0 = 0;
    for (let seq = 1; ; seq += 1) {
      const { state, ball } = bowl(engine, seq);
      engine = state;
      shown = applyBall(shown, ball);
      if (ball.over === 1) break;
      over0 += ball.totalRuns;
      expect(shown.game!.thisOver).toMatchObject({ over: 0, runs: over0 });
      expect(shown.game!.thisOver!.balls).toHaveLength(seq);
    }
    expect(shown.game!.thisOver).toMatchObject({ innings: 1, over: 1 });
    expect(shown.game!.thisOver!.balls).toHaveLength(1);
  });
});
