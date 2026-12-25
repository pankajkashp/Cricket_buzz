import { MAX_LEGAL_BALLS, OVERS_PER_INNINGS, BALLS_PER_OVER, WICKETS_PER_INNINGS } from './engine';
import { outcomesOf } from './outcome';

/**
 * How likely each side is to win, from nothing but the score. No AI and no guess: the same odds that bowl the match
 * (outcome.ts) are followed to every possible end.
 *
 * We start at the end and work backwards. With no ball left the answer is known: won, lost or tied. With one ball left
 * it is the average over everything that ball can do, and so on, up to the first ball of the match. All answers are kept
 * in two tables, so a lookup costs nothing while the match runs.
 *
 * What it does not know: who bowls the next overs (it takes an average bowler) and whether the next ball is a free hit.
 */
const AVERAGE_BOWLER = 71; // the mean rating of the six bowlers of a side
const MAX_RUNS = 300; // from here on the answer is as good as certain

const WIDTH = MAX_RUNS + 1;
const SIZE = (MAX_LEGAL_BALLS + 1) * (WICKETS_PER_INNINGS + 1) * WIDTH;
const at = (ballsLeft: number, wicketsLeft: number, runs: number) => (ballsLeft * (WICKETS_PER_INNINGS + 1) + wicketsLeft) * WIDTH + runs;

/** What one ball can do in each over, and how likely each of it is. */
const perOver = Array.from({ length: OVERS_PER_INNINGS }, (_, over) => outcomesOf(over, AVERAGE_BOWLER));

/** chase[balls left, wickets left, runs still needed] = the chance that the side batting second wins. A tie counts half. */
const chase = new Float32Array(SIZE);
/** first[balls left, wickets left, runs so far] = the chance that the side batting first wins. */
const first = new Float32Array(SIZE);

const chaseAt = (balls: number, wickets: number, need: number) => (need <= 0 ? 1 : need > MAX_RUNS ? 0 : chase[at(balls, wickets, need)]!);
const firstAt = (balls: number, wickets: number, runs: number) => (runs >= MAX_RUNS ? 1 : first[at(balls, wickets, runs)]!);

for (let balls = 0; balls <= MAX_LEGAL_BALLS; balls += 1) {
  const outcomes = perOver[Math.floor((MAX_LEGAL_BALLS - balls) / BALLS_PER_OVER)] ?? [];
  for (let wickets = 0; wickets <= WICKETS_PER_INNINGS; wickets += 1) {
    const over = balls === 0 || wickets === 0;
    // A wide keeps the ball but brings runs, so the smaller need must be known first.
    for (let need = 1; need <= MAX_RUNS; need += 1) {
      chase[at(balls, wickets, need)] = over
        ? need === 1 ? 0.5 : 0 // one run short of the target is a tie
        : outcomes.reduce((sum, o) => sum + o.chance * chaseAt(balls - o.balls, wickets - o.wickets, need - o.runs), 0);
    }
  }
}
for (let balls = 0; balls <= MAX_LEGAL_BALLS; balls += 1) {
  const outcomes = perOver[Math.floor((MAX_LEGAL_BALLS - balls) / BALLS_PER_OVER)] ?? [];
  for (let wickets = 0; wickets <= WICKETS_PER_INNINGS; wickets += 1) {
    const over = balls === 0 || wickets === 0;
    for (let runs = MAX_RUNS - 1; runs >= 0; runs -= 1) {
      first[at(balls, wickets, runs)] = over
        ? 1 - chaseAt(MAX_LEGAL_BALLS, WICKETS_PER_INNINGS, runs + 1)
        : outcomes.reduce((sum, o) => sum + o.chance * firstAt(balls - o.balls, wickets - o.wickets, runs + o.runs), 0);
    }
  }
}

type Score = { innings: number; runs: number; wickets: number; legalBalls: number; target: number | null };

/** The chance, 0 to 1, that the side that batted FIRST wins. The other side has the rest. Always the same side, so it can be drawn as one line. */
export function firstSideWins({ innings, runs, wickets, legalBalls, target }: Score): number {
  const balls = MAX_LEGAL_BALLS - legalBalls;
  const left = WICKETS_PER_INNINGS - wickets;
  const chance = innings === 1 || target === null ? firstAt(balls, left, runs) : 1 - chaseAt(balls, left, target - runs);
  return Math.round(chance * 1000) / 1000;
}

const MIN_TURN = 0.05; // a ball that moved the chance less than this is no turning point
const START = firstSideWins({ innings: 1, runs: 0, wickets: 0, legalBalls: 0, target: null });

/** The balls of one game that moved the chance most, biggest first. `change` > 0 means towards the side that batted first. */
export function turningPoints<T extends { firstSideWins: number }>(balls: T[], count: number): (T & { change: number })[] {
  return balls
    .map((ball, i) => ({ ...ball, change: ball.firstSideWins - (balls[i - 1]?.firstSideWins ?? START) }))
    .filter((ball) => Math.abs(ball.change) >= MIN_TURN)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, count);
}
