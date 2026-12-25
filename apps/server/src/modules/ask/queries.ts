import { BALLS_PER_OVER, MAX_LEGAL_BALLS } from '../../cricket/engine';
import type { GameState } from '../../cricket/types';
import { firstSideWins, turningPoints } from '../../cricket/winChance';
import { templateLine } from '../../ai/commentary';
import { prisma } from '../../lib/prisma';
import { loadBallsBySeqs } from '../matches/balls';
import { scorecardView } from '../matches/scorecardView';
import type { Intent, Question } from './intents';
import { resolvePlayer, type Player } from './resolvePlayer';

/**
 * `facts` = the numbers and names behind the answer. `text` = a correct answer written by code.
 * `exact` = do not let the AI reword it (lists and refusals). `evidence` = seqs of the balls that prove it.
 */
export type Result = { text: string; facts: Record<string, string | number>; evidence: number[]; exact?: boolean };

type Ball = {
  seq: number; innings: number; over: number; overEnd: boolean; strikerId: string; bowlerId: string;
  batRuns: number; totalRuns: number; isWicket: boolean; wicketType: string | null; extraType: string | null;
  scoreRuns: number; scoreWickets: number; scoreLegalBalls: number;
};
export type Context = {
  view: ReturnType<typeof scorecardView>;
  roster: Player[];
  teamName: (id: string) => string;
  balls: Ball[];
  lastBall: { overs: string; text: string } | null;
  previousResult: string | null;
};

/** Reads everything about the CURRENT game of the match. Null before the first game. */
export async function loadContext(matchId: string): Promise<Context | null> {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { currentGame: true } });
  const game = match?.currentGame;
  if (!game) return null;
  const state = game.state as unknown as GameState;
  const [balls, previous] = await Promise.all([
    prisma.ball.findMany({
      where: { gameId: game.id },
      orderBy: { seq: 'asc' },
      select: {
        seq: true, innings: true, over: true, overEnd: true, strikerId: true, bowlerId: true,
        batRuns: true, totalRuns: true, isWicket: true, wicketType: true, extraType: true,
        scoreRuns: true, scoreWickets: true, scoreLegalBalls: true,
      },
    }),
    prisma.game.findFirst({ where: { matchId, number: game.number - 1 }, select: { result: true } }),
  ]);
  const [last] = await loadBallsBySeqs(matchId, balls.slice(-1).map((b) => b.seq));
  return {
    view: scorecardView(state),
    roster: state.teams.flatMap((t) => t.players.map((p) => ({ id: p.id, name: p.name }))),
    teamName: (id) => state.teams.find((t) => t.id === id)!.name,
    balls,
    lastBall: last ? { overs: last.score.overs, text: templateLine(last) } : null,
    previousResult: previous?.result ?? null,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word === 'six' ? 'es' : 's'}`;
const say = (text: string, facts: Result['facts'] = {}, evidence: number[] = []): Result => ({ text, facts, evidence });
const exactly = (text: string, facts: Result['facts'] = {}, evidence: number[] = []): Result => ({ text, facts, evidence, exact: true });
const seqs = (balls: Ball[]) => balls.map((b) => b.seq);

const current = (c: Context) => c.view.innings.at(-1)!;
const inningsIn = (c: Context, q: Question) => c.view.innings.filter((i) => !q.innings || i.number === q.innings);
/** The innings the fan names, else the one being played. Undefined when the named one has not started. */
const asked = (c: Context, q: Question) => (q.innings ? c.view.innings.find((i) => i.number === q.innings) : current(c));
const NOT_STARTED = 'The second innings has not started yet.';
const batters = (c: Context, q: Question) => inningsIn(c, q).flatMap((i) => i.batting);
const bowlers = (c: Context, q: Question) => inningsIn(c, q).flatMap((i) => i.bowling);

type Batter = ReturnType<typeof batters>[number];

/** All rows that share the best value, so a tie is reported as a tie. */
function best<T>(rows: T[], value: (row: T) => number): T[] {
  const top = Math.max(...rows.map(value));
  return rows.filter((row) => value(row) === top);
}
/** "A", "A and B", "A, B and C" */
const list = new Intl.ListFormat('en-GB');
const names = (rows: { name: string }[]) => list.format(rows.map((r) => r.name));

/** "Who has the most X", for batters. */
function mostHit(c: Context, q: Question, what: 'fours' | 'sixes', runs: 4 | 6): Result {
  const leaders = best(batters(c, q).filter((b) => b[what] > 0), (b) => b[what]);
  if (leaders.length === 0) return exactly(`Nobody has hit a ${what === 'fours' ? 'four' : 'six'} yet in this game.`);
  const n = leaders[0]![what];
  const verb = leaders.length > 1 ? 'have each' : 'has';
  const unit = plural(n, what === 'fours' ? 'four' : 'six');
  const proof = c.balls.filter((b) => b.batRuns === runs && leaders.some((l) => l.id === b.strikerId));
  return say(`${names(leaders)} ${verb} hit the most ${what} in this game: ${unit}.`, { players: names(leaders), [what]: n }, seqs(proof));
}

function playerHit(c: Context, player: Player, what: 'fours' | 'sixes', runs: 4 | 6): Result {
  const b = batterCard(c, player);
  if (!b) return exactly(`${player.name} has not batted yet in this game.`);
  const unit = plural(b[what], what === 'fours' ? 'four' : 'six');
  const proof = c.balls.filter((x) => x.strikerId === player.id && x.batRuns === runs);
  return say(`${player.name} has hit ${unit} in this game.`, { player: player.name, [what]: b[what] }, seqs(proof));
}

const batterCard = (c: Context, player: Player): Batter | undefined => c.view.innings.flatMap((i) => i.batting).find((b) => b.id === player.id);

/** What a chase still needs, or the reason why that question has no answer now. */
function chase(c: Context): { need: number; ballsLeft: number; rate: number; team: string } | Result {
  if (c.view.status === 'COMPLETED') return exactly(`This game is over: ${c.view.result}.`, { result: c.view.result ?? '' });
  const inn = current(c);
  if (inn.number === 1 || inn.required === null || inn.rrr === null) {
    return exactly('There is no target yet: the first innings is still on.');
  }
  return { need: inn.required, ballsLeft: MAX_LEGAL_BALLS - inn.legalBalls, rate: inn.rrr, team: c.teamName(inn.battingTeamId) };
}

/** Chances are shown in whole percent, and nothing is certain before the last ball. */
const percentOf = (chance: number) => Math.min(99, Math.max(1, Math.round(chance * 100)));

type Query = (c: Context, q: Question) => Result;
type PlayerQuery = (c: Context, player: Player) => Result;

const PLAYER_QUERIES: Partial<Record<Intent, PlayerQuery>> = {
  PLAYER_RUNS: (c, player) => {
    const b = batterCard(c, player);
    if (!b) return exactly(`${player.name} has not batted yet in this game.`);
    return say(
      `${player.name} has scored ${plural(b.runs, 'run')} off ${plural(b.balls, 'ball')} at a strike rate of ${b.strikeRate}${b.out ? ' and is out' : ''}.`,
      { player: player.name, runs: b.runs, balls: b.balls, strikeRate: b.strikeRate, status: b.out ? 'out' : 'not out' },
      seqs(c.balls.filter((x) => x.strikerId === player.id && x.batRuns > 0)),
    );
  },
  PLAYER_SIXES: (c, player) => playerHit(c, player, 'sixes', 6),
  PLAYER_FOURS: (c, player) => playerHit(c, player, 'fours', 4),
  PLAYER_BOWLING: (c, player) => {
    const b = c.view.innings.flatMap((i) => i.bowling).find((x) => x.id === player.id);
    if (!b) return exactly(`${player.name} has not bowled yet in this game.`);
    return say(
      `${player.name} has taken ${plural(b.wickets, 'wicket')} for ${plural(b.runs, 'run')} in ${b.overs} overs, an economy of ${b.economy}.`,
      { player: player.name, wickets: b.wickets, runs: b.runs, overs: b.overs, economy: b.economy },
      seqs(c.balls.filter((x) => x.bowlerId === player.id && x.isWicket && x.wicketType !== 'RUN_OUT')),
    );
  },
};

const QUERIES: Partial<Record<Intent, Query>> = {
  TOP_SCORER: (c, q) => {
    const leaders = best(batters(c, q).filter((b) => b.runs > 0), (b) => b.runs);
    if (leaders.length === 0) return exactly('Nobody has scored a run yet in this innings.');
    const proof = seqs(c.balls.filter((b) => leaders.some((l) => l.id === b.strikerId) && b.batRuns > 0));
    const { runs, balls } = leaders[0]!;
    if (leaders.length > 1) return exactly(`${names(leaders)} are level at the top with ${plural(runs, 'run')} each.`, { players: names(leaders), runs }, proof);
    return say(`${names(leaders)} is the top scorer with ${plural(runs, 'run')} off ${plural(balls, 'ball')}.`, { topScorer: names(leaders), runs, balls }, proof);
  },
  MOST_SIXES: (c, q) => mostHit(c, q, 'sixes', 6),
  MOST_FOURS: (c, q) => mostHit(c, q, 'fours', 4),
  TOP_WICKET_TAKER: (c, q) => {
    const most = best(bowlers(c, q).filter((b) => b.wickets > 0), (b) => b.wickets);
    if (most.length === 0) return exactly('No bowler has taken a wicket yet.');
    const { wickets, runs } = most[0]!;
    const proof = seqs(c.balls.filter((b) => b.isWicket && b.wicketType !== 'RUN_OUT' && most.some((m) => m.id === b.bowlerId)));
    if (most.length > 1) {
      const figures = best(most, (b) => -b.runs); // same wickets: fewer runs is better
      const bestLine = figures.length === 1 ? ` The best figures are ${figures[0]!.name}'s, ${wickets} for ${figures[0]!.runs}.` : '';
      return exactly(`${names(most)} lead with ${plural(wickets, 'wicket')} each.${bestLine}`, { bowlers: names(most), wickets }, proof);
    }
    return say(`${names(most)} has the most wickets: ${wickets} for ${plural(runs, 'run')}.`, { bowler: names(most), wickets, runs }, proof);
  },
  CURRENT_SCORE: (c, q) => {
    const inn = asked(c, q);
    if (!inn) return exactly(NOT_STARTED);
    const facts = { team: c.teamName(inn.battingTeamId), score: `${inn.runs}/${inn.wickets}`, overs: inn.overs };
    if (inn !== current(c)) return exactly(`${facts.team} made ${facts.score} in ${inn.overs} overs in the first innings.`, facts);
    if (c.view.status === 'COMPLETED') return exactly(`${c.view.result}. The last innings ended at ${facts.score} in ${inn.overs} overs.`, facts);
    const crease = inn.batting.filter((b) => b.atCrease).map((b) => `${b.name} ${b.runs} (${b.balls})`).join(' and ');
    const bowler = inn.bowling.find((b) => b.current)?.name;
    return exactly(
      `${facts.team} are ${facts.score} after ${inn.overs} overs${inn.target ? `, chasing ${inn.target}` : ''}. ` +
        `At the crease: ${crease}.${bowler ? ` ${bowler} is bowling.` : ''}`,
      { ...facts, ...(inn.target && { target: inn.target }), atTheCrease: crease, ...(bowler && { bowler }) },
    );
  },
  LAST_BALL: (c) =>
    c.lastBall && c.balls.length > 0
      ? exactly(`Ball ${c.lastBall.overs}: ${c.lastBall.text}`, { ball: c.lastBall.overs }, seqs(c.balls.slice(-1)))
      : exactly('No ball has been bowled yet in this game.'),
  LAST_WICKET: (c, q) => {
    const inn = asked(c, q);
    if (!inn) return exactly(NOT_STARTED);
    const team = c.teamName(inn.battingTeamId);
    const last = inn.fallOfWickets.at(-1);
    if (!last) return exactly(`${team} have not lost a wicket yet.`, { team });
    const how = inn.batting.find((b) => b.id === last.playerId)?.dismissal;
    const score = `${last.runs}/${last.wicket}`;
    return exactly(
      `The last wicket was ${last.name}${how ? ` (${how})` : ''}. ${team} were ${score} after ${last.overs} overs.`,
      { player: last.name, ...(how && { how }), score, overs: last.overs },
      seqs(c.balls.filter((b) => b.innings === inn.number && b.isWicket).slice(-1)),
    );
  },
  OVERS_LEFT: (c) => {
    const inn = current(c);
    if (inn.complete) return exactly('This innings is over, so no balls are left in it.');
    const left = MAX_LEGAL_BALLS - inn.legalBalls;
    const overs = `${Math.floor(left / BALLS_PER_OVER)}.${left % BALLS_PER_OVER}`;
    return exactly(`${overs} overs are left in this innings (${plural(left, 'ball')}).`, { oversLeft: overs, ballsLeft: left });
  },
  DOT_BALLS: (c, q) => {
    const inn = asked(c, q);
    if (!inn) return exactly(NOT_STARTED);
    const team = c.teamName(inn.battingTeamId);
    const dots = c.balls.filter((b) => b.innings === inn.number && b.totalRuns === 0).length;
    return exactly(`${team} have faced ${plural(dots, 'dot ball')} in ${inn.overs} overs.`, { team, dotBalls: dots, overs: inn.overs });
  },
  GREETING: () => exactly('Hello! Ask me about this game: the score, a player, the last wicket or the runs still needed.'),
  RUN_RATE: (c, q) => {
    const inn = asked(c, q);
    if (!inn) return exactly(NOT_STARTED);
    const team = c.teamName(inn.battingTeamId);
    if (inn !== current(c)) return exactly(`${team} scored at ${inn.runRate} runs per over in the first innings.`, { team, runRate: inn.runRate });
    return say(`${team} are scoring at ${inn.runRate} runs per over.`, { team, runRate: inn.runRate, runs: inn.runs, overs: inn.overs });
  },
  REQUIRED_RUNS: (c) => {
    const now = chase(c);
    if ('text' in now) return now;
    return say(`${now.team} need ${plural(now.need, 'run')} from ${plural(now.ballsLeft, 'ball')} to win.`, { team: now.team, runsNeeded: now.need, ballsLeft: now.ballsLeft });
  },
  REQUIRED_RATE: (c) => {
    const now = chase(c);
    if ('text' in now) return now;
    return say(
      `${now.team} need ${now.rate} runs per over: ${plural(now.need, 'run')} from ${plural(now.ballsLeft, 'ball')}.`,
      { team: now.team, requiredRate: now.rate, runsNeeded: now.need, ballsLeft: now.ballsLeft },
    );
  },
  RUNS_IN_LAST_N_OVERS: (c, q) => {
    const inn = current(c);
    const balls = c.balls.filter((b) => b.innings === inn.number);
    const done = balls.filter((b) => b.overEnd).map((b) => b.over); // only finished overs, so the number is comparable
    const overs = done.slice(-q.overs);
    if (overs.length === 0) return exactly('No over has been completed yet in this innings.');
    const inThem = balls.filter((b) => overs.includes(b.over));
    const runs = inThem.reduce((sum, b) => sum + b.totalRuns, 0);
    const wickets = inThem.filter((b) => b.isWicket).length;
    const team = c.teamName(inn.battingTeamId);
    const facts = { team, completedOvers: overs.length, runs, wicketsLost: wickets };
    const proof = seqs(inThem.filter((b) => b.totalRuns >= 4 || b.isWicket));
    const scored = `${team} scored ${plural(runs, 'run')} and lost ${wickets === 0 ? 'no wicket' : plural(wickets, 'wicket')}`;
    if (overs.length < q.overs) {
      return exactly(`Only ${plural(overs.length, 'over')} ${overs.length === 1 ? 'has' : 'have'} been completed in this innings: ${scored}.`, facts, proof);
    }
    return say(`${scored} in the last ${overs.length === 1 ? 'completed over' : `${overs.length} completed overs`}.`, facts, proof);
  },
  HIGHEST_STRIKE_RATE: (c, q) => {
    const MIN_BALLS = 10; // one lucky six off one ball is not a strike rate
    const leaders = best(batters(c, q).filter((b) => b.balls >= MIN_BALLS), (b) => b.strikeRate);
    if (leaders.length === 0) return exactly(`No batter has faced ${MIN_BALLS} balls yet, so a strike rate says little.`);
    const { runs, balls, strikeRate } = leaders[0]!;
    if (leaders.length > 1) return exactly(`${names(leaders)} share the best strike rate: ${strikeRate}.`, { players: names(leaders), strikeRate });
    return say(
      `${names(leaders)} has the best strike rate: ${strikeRate} (${runs} off ${balls}), counting batters who faced at least ${MIN_BALLS} balls.`,
      { player: names(leaders), strikeRate, runs, balls, minimumBalls: MIN_BALLS },
    );
  },
  BEST_ECONOMY: (c, q) => {
    const leaders = best(bowlers(c, q).filter((b) => Number(b.overs) >= 1), (b) => -b.economy);
    if (leaders.length === 0) return exactly('No bowler has completed an over yet.');
    const { economy, overs, runs } = leaders[0]!;
    if (leaders.length > 1) return exactly(`${names(leaders)} share the best economy: ${economy} runs per over.`, { players: names(leaders), economy });
    return say(`${names(leaders)} is the most economical bowler: ${economy} runs per over (${plural(runs, 'run')} in ${overs} overs).`, { bowler: names(leaders), economy, runs, overs });
  },
  CURRENT_PARTNERSHIP: (c) => {
    const inn = current(c);
    const pair = inn.batting.filter((b) => b.atCrease);
    if (pair.length < 2) return exactly('There is no partnership at the moment: the innings is over.');
    const { runs, balls } = inn.partnership;
    return say(`${names(pair)} have added ${plural(runs, 'run')} off ${plural(balls, 'ball')} together.`, { batters: names(pair), runs, balls });
  },
  FALL_OF_WICKETS: (c, q) => {
    const inn = (q.innings && c.view.innings.find((i) => i.number === q.innings)) || current(c);
    const team = c.teamName(inn.battingTeamId);
    if (inn.fallOfWickets.length === 0) return exactly(`${team} have not lost a wicket yet.`, { team });
    const list = inn.fallOfWickets.map((f) => `${f.runs}/${f.wicket} (${f.name}, ${f.overs} ov)`).join(', ');
    return exactly(`${team} lost their wickets at ${list}.`, { team, fallOfWickets: list }, seqs(c.balls.filter((b) => b.innings === inn.number && b.isWicket)));
  },
  EXTRAS: (c, q) => {
    const inn = (q.innings && c.view.innings.find((i) => i.number === q.innings)) || current(c);
    const { wides, noBalls, byes, legByes } = inn.extras;
    const total = wides + noBalls + byes + legByes;
    const team = c.teamName(inn.battingTeamId);
    return exactly(
      `${team} got ${plural(total, 'extra run')}: wides ${wides}, no-balls ${noBalls}, byes ${byes}, leg byes ${legByes}.`,
      { team, total, wides, noBalls, byes, legByes },
      seqs(c.balls.filter((b) => b.innings === inn.number && b.extraType)),
    );
  },
  WIN_CHANCE: (c) => {
    if (c.view.status === 'COMPLETED') return exactly(`This game is over: ${c.view.result}.`, { result: c.view.result ?? '' });
    const first = percentOf(c.view.firstSideWins);
    const sides = c.view.innings.length > 1 ? c.view.innings.map((i) => i.battingTeamId) : [current(c).battingTeamId, current(c).bowlingTeamId];
    const [a, b] = sides.map(c.teamName) as [string, string];
    return exactly(
      `Nobody can know who will win. Going by the runs, balls and wickets left, ${a} have a ${first}% chance and ${b} ${100 - first}%.`,
      { [a]: first, [b]: 100 - first },
    );
  },
  TURNING_POINT: (c) => {
    const target = c.view.innings[1]?.target ?? null;
    const chances = c.balls.map((b) => ({
      ...b,
      firstSideWins: firstSideWins({ innings: b.innings, runs: b.scoreRuns, wickets: b.scoreWickets, legalBalls: b.scoreLegalBalls, target }),
    }));
    const [turn] = turningPoints(chances, 1);
    if (!turn) return exactly('No single ball has changed this game much yet.');
    const inn = c.view.innings[turn.innings - 1]!;
    const team = c.teamName((turn.change > 0) === (turn.innings === 1) ? inn.battingTeamId : inn.bowlingTeamId);
    const points = Math.round(Math.abs(turn.change) * 100);
    const over = `${turn.over}.${turn.scoreLegalBalls - turn.over * BALLS_PER_OVER}`;
    return exactly(
      `The biggest turn so far was ball ${over} of innings ${turn.innings}: it raised the chance of ${team} to win by ${plural(points, 'point')} out of 100.`,
      { team, ball: over, innings: turn.innings, points },
      [turn.seq],
    );
  },
  MATCH_RESULT: (c) => {
    if (c.view.status === 'COMPLETED') return exactly(`${c.view.result}.`, { result: c.view.result ?? '' });
    const before = c.previousResult ? ` The previous game: ${c.previousResult}.` : '';
    return exactly(`This game is still on, so there is no result yet.${before}`, c.previousResult ? { previousResult: c.previousResult } : {});
  },
};

const REFUSAL =
  'I can only answer from the stored data of the current game: scores, batters, bowlers, partnerships and run rates. ' +
  'Try "Who is the top scorer?" or "How many runs came in the last 3 overs?"';

/** Runs the ONE fixed function that belongs to the intent. No text from the fan or the AI ever becomes a query. */
export function runQuery(c: Context, q: Question): Result {
  const forPlayer = PLAYER_QUERIES[q.intent];
  if (forPlayer) {
    if (!q.player) return exactly('Which player do you mean? Please add the name.');
    const found = resolvePlayer(q.player, c.roster);
    if (found.kind === 'ambiguous') return exactly(`Did you mean ${found.players.map((p) => p.name).join(' or ')}?`);
    if (found.kind === 'none') return exactly('That player is not in this game, so I have no numbers for them.');
    return forPlayer(c, found.player);
  }
  return QUERIES[q.intent]?.(c, q) ?? exactly(REFUSAL);
}
