import { drawOutcome, type Outcome } from './outcome';
import { Rng } from './rng';
import type { BatterCard, BowlerCard, Delivery, GameState, InningsState, PlayerRef, TeamRef, WicketType } from './types';

export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 20;
export const MAX_LEGAL_BALLS = BALLS_PER_OVER * OVERS_PER_INNINGS;
export const MAX_OVERS_PER_BOWLER = 4;
export const WICKETS_PER_INNINGS = 10;

const emptyBatter = (): BatterCard => ({ runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: null });
const emptyBowler = (): BowlerCard => ({ legalBalls: 0, runs: 0, wickets: 0, maidens: 0 });
const byBattingOrder = (team: TeamRef): PlayerRef[] => [...team.players].sort((a, b) => a.battingOrder - b.battingOrder);

export function teamOf(state: GameState, teamId: string): TeamRef {
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) throw new Error(`unknown team ${teamId}`);
  return team;
}

export function playerOf(state: GameState, playerId: string): PlayerRef {
  for (const team of state.teams) {
    const player = team.players.find((p) => p.id === playerId);
    if (player) return player;
  }
  throw new Error(`unknown player ${playerId}`);
}

export function currentInnings(state: GameState): InningsState {
  return state.innings[state.innings.length - 1]!;
}

function newInnings(number: 1 | 2, batting: TeamRef, bowling: TeamRef, target: number | null): InningsState {
  const [first, second] = byBattingOrder(batting);
  if (!first || !second) throw new Error('a team needs at least two players');
  return {
    number,
    battingTeamId: batting.id,
    bowlingTeamId: bowling.id,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    target,
    batters: { [first.id]: emptyBatter(), [second.id]: emptyBatter() },
    battedOrder: [first.id, second.id],
    bowlers: {},
    striker: first.id,
    nonStriker: second.id,
    bowler: null,
    lastOverBowler: null,
    overRuns: 0,
    overBowlerRuns: 0,
    overStarted: false,
    fallOfWickets: [],
    partnership: { runs: 0, balls: 0 },
    complete: false,
  };
}

/** A new game: the toss (seeded) decides who bats first. */
export function createGame(teams: [TeamRef, TeamRef], seed: number): GameState {
  const rng = new Rng(seed);
  const battingFirst = rng.next() < 0.5 ? teams[0] : teams[1];
  const bowlingFirst = battingFirst === teams[0] ? teams[1] : teams[0];
  return {
    version: 1,
    teams,
    battingFirstId: battingFirst.id,
    innings: [newInnings(1, battingFirst, bowlingFirst, null)],
    rngState: rng.state,
    freeHit: false,
    status: 'LIVE',
    result: null,
  };
}

/**
 * Picks the bowler for a new over: never the bowler of the previous over, never more than 4 overs.
 * Among the main bowlers we prefer the one with the most overs left (ties broken by the seeded RNG,
 * weighted by rating). Spreading overs this way means the 20 overs can always be completed.
 */
function chooseBowler(inn: InningsState, bowling: TeamRef, rng: Rng): string {
  const oversBowled = (id: string) => Math.floor((inn.bowlers[id]?.legalBalls ?? 0) / BALLS_PER_OVER);
  const allowed = bowling.players.filter((p) => p.id !== inn.lastOverBowler && oversBowled(p.id) < MAX_OVERS_PER_BOWLER);
  const regulars = allowed.filter((p) => p.bowlingRating > 0);
  const pool = regulars.length > 0 ? regulars : allowed; // part-timers only as a last resort
  const mostLeft = Math.min(...pool.map((p) => oversBowled(p.id)));
  const candidates = pool.filter((p) => oversBowled(p.id) === mostLeft);
  const weights = Object.fromEntries(candidates.map((p) => [p.id, Math.max(1, p.bowlingRating)]));
  return rng.weighted(weights);
}

function dismissalText(type: WicketType, bowlerName: string): string {
  switch (type) {
    case 'BOWLED':
      return `b ${bowlerName}`;
    case 'CAUGHT':
      return `caught, b ${bowlerName}`; // we have no fielder data, so we never name one
    case 'LBW':
      return `lbw b ${bowlerName}`;
    case 'STUMPED':
      return `st b ${bowlerName}`;
    case 'RUN_OUT':
      return 'run out';
  }
}

function resultText(state: GameState): string {
  const [first, second] = state.innings as [InningsState, InningsState];
  const target = second.target!;
  if (second.runs >= target) {
    const wicketsLeft = WICKETS_PER_INNINGS - second.wickets;
    return `${teamOf(state, second.battingTeamId).name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
  }
  if (second.runs === first.runs) return 'Match tied';
  const margin = first.runs - second.runs;
  return `${teamOf(state, first.battingTeamId).name} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

/**
 * Bowls one delivery. Pure: the input state is not changed; a new state and the delivery are returned.
 * All randomness comes from the seeded RNG stored in the state.
 * `forced` is for unit tests only: it skips the random draw so a rule can be tested with an exact outcome.
 */
export function nextDelivery(prev: GameState, forced?: Outcome): { state: GameState; delivery: Delivery } {
  if (prev.status === 'COMPLETED') throw new Error('game is already completed');
  const state = structuredClone(prev);
  const rng = new Rng(state.rngState);
  const inn = currentInnings(state);

  const over = Math.floor(inn.legalBalls / BALLS_PER_OVER);
  if (!inn.bowler) {
    inn.bowler = chooseBowler(inn, teamOf(state, inn.bowlingTeamId), rng);
    inn.overRuns = 0;
    inn.overBowlerRuns = 0;
  }
  inn.overStarted = true;

  const bowlerId = inn.bowler;
  const strikerId = inn.striker;
  const nonStrikerId = inn.nonStriker;
  const bowlerRef = playerOf(state, bowlerId);
  const striker = inn.batters[strikerId]!;
  const bowler = (inn.bowlers[bowlerId] ??= emptyBowler());
  const wasFreeHit = state.freeHit;

  const outcome = forced ?? drawOutcome(rng, over, bowlerRef.bowlingRating, wasFreeHit);

  let batRuns = 0;
  let extra: Delivery['extra'] = null;
  let isLegal = true;
  let runningRuns = 0; // runs physically run between the wickets: an odd number swaps the strike
  let bowlerRuns = 0; // runs charged to the bowler (not byes / leg-byes)
  let wicket: Delivery['wicket'] = null;

  switch (outcome.kind) {
    case 'RUNS':
      batRuns = outcome.runs;
      runningRuns = outcome.runs === 4 || outcome.runs === 6 ? 0 : outcome.runs;
      bowlerRuns = batRuns;
      striker.balls += 1;
      break;
    case 'WICKET':
      striker.balls += 1;
      wicket = { type: outcome.type, playerOutId: strikerId, creditedToBowler: outcome.type !== 'RUN_OUT' };
      break;
    case 'WIDE':
      isLegal = false;
      extra = { type: 'WIDE', runs: outcome.runs };
      inn.extras.wides += outcome.runs;
      bowlerRuns = outcome.runs; // a wide does not count as a ball faced
      break;
    case 'NO_BALL':
      isLegal = false;
      batRuns = outcome.batRuns;
      extra = { type: 'NO_BALL', runs: 1 };
      inn.extras.noBalls += 1;
      runningRuns = batRuns === 4 || batRuns === 6 ? 0 : batRuns;
      bowlerRuns = 1 + batRuns;
      striker.balls += 1; // a no-ball counts as a ball faced by the batter
      break;
    case 'BYE':
    case 'LEG_BYE':
      extra = { type: outcome.kind, runs: outcome.runs };
      if (outcome.kind === 'BYE') inn.extras.byes += outcome.runs;
      else inn.extras.legByes += outcome.runs;
      runningRuns = outcome.runs === 4 ? 0 : outcome.runs;
      striker.balls += 1;
      break;
  }

  if (batRuns === 4) striker.fours += 1;
  if (batRuns === 6) striker.sixes += 1;
  striker.runs += batRuns;

  const totalRuns = batRuns + (extra?.runs ?? 0);
  inn.runs += totalRuns;
  inn.overRuns += totalRuns;
  inn.overBowlerRuns += bowlerRuns;
  bowler.runs += bowlerRuns;
  inn.partnership.runs += totalRuns;
  if (outcome.kind !== 'WIDE') inn.partnership.balls += 1;
  if (isLegal) {
    inn.legalBalls += 1;
    bowler.legalBalls += 1;
  }
  // Free hit after a no-ball; it carries over if the free-hit delivery is a wide.
  state.freeHit = outcome.kind === 'NO_BALL' || (wasFreeHit && outcome.kind === 'WIDE');

  if (wicket) {
    inn.wickets += 1;
    striker.out = true;
    striker.dismissal = dismissalText(wicket.type, bowlerRef.name);
    if (wicket.creditedToBowler) bowler.wickets += 1;
    inn.fallOfWickets.push({ wicket: inn.wickets, runs: inn.runs, legalBalls: inn.legalBalls, playerId: strikerId });
    inn.partnership = { runs: 0, balls: 0 };
    if (inn.wickets < WICKETS_PER_INNINGS) {
      const next = byBattingOrder(teamOf(state, inn.battingTeamId))[inn.battedOrder.length]!;
      inn.batters[next.id] = emptyBatter();
      inn.battedOrder.push(next.id);
      inn.striker = next.id; // the new batter takes the dismissed batter's end
    }
  }

  if (runningRuns % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];

  const overEnd = isLegal && inn.legalBalls % BALLS_PER_OVER === 0;
  if (overEnd) {
    if (inn.overBowlerRuns === 0) bowler.maidens += 1;
    inn.lastOverBowler = bowlerId;
    inn.bowler = null;
    inn.overStarted = false;
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker]; // ends change after every over
  }

  const chased = inn.target !== null && inn.runs >= inn.target;
  const inningsEnd = inn.wickets === WICKETS_PER_INNINGS || inn.legalBalls === MAX_LEGAL_BALLS || chased;
  let gameEnd = false;
  if (inningsEnd) {
    inn.complete = true;
    state.freeHit = false;
    if (inn.number === 1) {
      const batting = teamOf(state, inn.bowlingTeamId);
      const bowling = teamOf(state, inn.battingTeamId);
      state.innings.push(newInnings(2, batting, bowling, inn.runs + 1));
    } else {
      gameEnd = true;
      state.status = 'COMPLETED';
      state.result = resultText(state);
    }
  }

  state.rngState = rng.state;

  const delivery: Delivery = {
    innings: inn.number,
    over,
    ballInOver: inn.legalBalls - over * BALLS_PER_OVER,
    isLegal,
    strikerId,
    nonStrikerId,
    bowlerId,
    batRuns,
    extra,
    totalRuns,
    wicket,
    freeHit: wasFreeHit,
    score: { runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legalBalls },
    target: inn.target,
    events: { overEnd, inningsEnd, gameEnd },
    result: state.result,
  };
  return { state, delivery };
}
