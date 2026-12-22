import { playerOf, WICKETS_PER_INNINGS } from '../../cricket/engine';
import { oversText, runRate } from '../../cricket/scorecard';
import type { GameState } from '../../cricket/types';

/** One thing worth telling about an innings, written by code. `evidenceSeqs` are the balls that prove it. */
export type Highlight = { id: string; text: string; evidenceSeqs: number[] };

export type SummaryBall = {
  seq: number; over: number; overEnd: boolean; strikerId: string; nonStrikerId: string; bowlerId: string;
  batRuns: number; totalRuns: number; isWicket: boolean; wicketType: string | null;
};
export type InningsFacts = { headline: string; highlights: Highlight[] };

const MAX_EVIDENCE = 6;
/** "20 overs", "19.4 overs" */
const oversIn = (legalBalls: number) => oversText(legalBalls).replace('.0', '');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word === 'six' ? 'es' : 's'}`;
const sum = (balls: SummaryBall[]) => balls.reduce((total, b) => total + b.totalRuns, 0);

/** Cuts the list into runs of neighbours: a new group starts after every ball for which `endsAfter` is true. */
function split(balls: SummaryBall[], endsAfter: (b: SummaryBall) => boolean): SummaryBall[][] {
  const groups: SummaryBall[][] = [[]];
  for (const ball of balls) {
    groups.at(-1)!.push(ball);
    if (endsAfter(ball)) groups.push([]);
  }
  return groups.filter((g) => g.length > 0);
}

/**
 * Everything the summary may say about one finished innings, the most important highlight first.
 * Pure: snapshot and balls in, sentences out. All numbers are counted here, none by the AI.
 */
export function inningsFacts(state: GameState, number: number, balls: SummaryBall[]): InningsFacts {
  const inn = state.innings[number - 1]!;
  const team = state.teams.find((t) => t.id === inn.battingTeamId)!.name;
  const name = (id: string) => playerOf(state, id).name;
  const highlights: Highlight[] = [];
  const add = (id: string, text: string, evidence: SummaryBall[]) =>
    highlights.push({ id, text, evidenceSeqs: evidence.slice(-MAX_EVIDENCE).map((b) => b.seq) });

  const batters = Object.entries(inn.batters).filter(([, b]) => b.runs > 0).sort(([, a], [, b]) => b.runs - a.runs || a.balls - b.balls);
  const batting = ([id, b]: (typeof batters)[number], note: string) =>
    add(
      `BATTER_${id}`,
      `${name(id)} made ${b.runs} off ${plural(b.balls, 'ball')} with ${plural(b.fours, 'four')} and ${plural(b.sixes, 'six')}${note}.`,
      balls.filter((x) => x.strikerId === id && x.batRuns >= 4),
    );
  const bowlers = Object.entries(inn.bowlers).filter(([, b]) => b.wickets > 0).sort(([, a], [, b]) => b.wickets - a.wickets || a.runs - b.runs);
  const bowling = ([id, b]: (typeof bowlers)[number], note: string) =>
    add(
      `BOWLER_${id}`,
      `${name(id)} took ${plural(b.wickets, 'wicket')} for ${plural(b.runs, 'run')} in ${oversIn(b.legalBalls)} overs${note}.`,
      balls.filter((x) => x.bowlerId === id && x.isWicket && x.wicketType !== 'RUN_OUT'),
    );

  if (batters[0]) batting(batters[0], ', the highest score of the innings');
  if (bowlers[0]) bowling(bowlers[0], ', the best figures of the innings');

  // A partnership is everything between two wickets. The pair comes from its first ball.
  const stand = split(balls, (b) => b.isWicket).reduce((a, b) => (sum(b) > sum(a) ? b : a));
  const pair = `${name(stand[0]!.strikerId)} and ${name(stand[0]!.nonStrikerId)}`;
  add('PARTNERSHIP', `${pair} added ${plural(sum(stand), 'run')} together, the biggest partnership.`, stand.filter((b) => b.batRuns >= 4));

  const overs = split(balls, (b) => b.overEnd);
  const overLine = (over: SummaryBall[]) => `Over ${over[0]!.over + 1}, bowled by ${name(over[0]!.bowlerId)},`;
  const big = overs.reduce((a, b) => (sum(b) > sum(a) ? b : a));
  add('BIG_OVER', `${overLine(big)} went for ${plural(sum(big), 'run')}, the most expensive of the innings.`, big);
  const full = overs.filter((o) => o.at(-1)!.overEnd);
  if (full.length > 1) {
    const tight = full.reduce((a, b) => (sum(b) < sum(a) ? b : a));
    add('TIGHT_OVER', `${overLine(tight)} went for ${plural(sum(tight), 'run')}, the tightest of the innings.`, tight);
  }
  if (batters[1]) batting(batters[1], '');
  if (bowlers[1]) bowling(bowlers[1], '');

  const oversAndRate = `${oversIn(inn.legalBalls)} overs, a run rate of ${runRate(inn.runs, inn.legalBalls)}`;
  const chase = inn.target ? ` chasing ${inn.target}` : '';
  const score = inn.wickets === WICKETS_PER_INNINGS ? `${inn.runs} all out` : `${inn.runs}/${inn.wickets}`;
  const result = number === 2 && state.result ? ` ${state.result}.` : '';
  const headline = `${team} made ${score}${chase} in ${oversAndRate}.${result}`;
  return { headline, highlights };
}

