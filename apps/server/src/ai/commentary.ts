import { z } from 'zod';
import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { completeJson } from './json';
import type { LlmProvider } from './provider';
import { onlyKnownNumbers } from './verify';

const HOW_OUT = { BOWLED: 'bowled', CAUGHT: 'caught', LBW: 'lbw', RUN_OUT: 'run out', STUMPED: 'stumped' };

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

function runsText(runs: number): string {
  if (runs === 0) return 'no run';
  if (runs === 4) return 'FOUR';
  if (runs === 6) return 'SIX';
  return count(runs, 'run', 'runs');
}

/** What happened, in plain words: "FOUR", "2 leg byes", "WICKET! Mehta is caught". */
function outcomeText(ball: BallDTO): string {
  const { extra, wicket, batRuns } = ball;
  let runs = runsText(batRuns);
  if (extra?.type === 'WIDE') runs = extra.runs === 1 ? 'wide' : `${extra.runs} wides`;
  if (extra?.type === 'NO_BALL') runs = batRuns > 0 ? `no-ball and ${runs}` : 'no-ball';
  if (extra?.type === 'BYE') runs = count(extra.runs, 'bye', 'byes');
  if (extra?.type === 'LEG_BYE') runs = count(extra.runs, 'leg bye', 'leg byes');
  if (!wicket) return runs;
  const out = `WICKET! ${wicket.playerOut.name} is ${HOW_OUT[wicket.type]}`;
  return ball.totalRuns > 0 ? `${out} (${runs})` : out;
}

/** The line used when there is no AI line: always correct, built only from the ball's own fields. */
export function templateLine(ball: BallDTO): string {
  const { score, events } = ball;
  const line = `${ball.bowler.name} to ${ball.striker.name}, ${outcomeText(ball)}. ${score.runs}/${score.wickets} after ${score.overs}.`;
  if (events.gameEnd && ball.result) return `${line} ${ball.result}.`;
  return events.inningsEnd ? `${line} End of the innings.` : line;
}

/** Everything the AI gets to know about a ball. It cannot repeat a fact that is not here. */
function factsOf(ball: BallDTO) {
  const { score } = ball;
  return {
    bowler: ball.bowler.name,
    batter: ball.striker.name,
    result: outcomeText(ball),
    runs: ball.totalRuns,
    score: `${score.runs}/${score.wickets}`,
    overs: score.overs,
    ...(ball.freeHit && { freeHit: true }),
    ...(score.required !== null && { runsNeededToWin: score.required }),
    ...(ball.result && { matchResult: ball.result }),
  };
}

const MAX_WORDS = 25;

/**
 * The only words an AI line may use, besides the words in the facts. An allow-list, not a ban-list: the AI can
 * invent things in endless ways ("edges it", "plays and misses", "off the mark"), and nobody can list them all.
 * None of these words says more about a ball than who bowled, who batted and what the result was.
 */
const VOCABULARY = new Set(
  `a an and the it its is are was for from off to of by on in at with as but this that here now he his him what
   ball delivery over score scoreboard total run runs single dot one two three four five six seven boundary maximum wide wides bye byes leg no-ball free hit
   hits smashes hammers launches blasts cracks sends takes gets grabs collects picks up adds scores earns makes
   bowls concedes gives keeps holds quiet tight stays stands moves goes ticks along comes nothing no not any extra extras
   wicket out bowled caught lbw stumped run-out dismissed departs gone removes falls big huge massive superb brilliant
   great lovely excellent terrific fantastic good clean powerful simple side team batter bowler after needs need more
   win wins won match innings end ends`.split(/\s+/),
);

/** Words that claim an outcome, and whether that outcome really happened. */
function claims(ball: BallDTO): [RegExp, boolean][] {
  const { batRuns, totalRuns, extra, wicket } = ball;
  return [
    [/\b(six|maximum)\b/i, batRuns === 6],
    [/\bfour\b/i, batRuns === 4 || totalRuns === 4],
    [/\bboundary\b/i, batRuns === 4 || batRuns === 6],
    [/\bsingle\b/i, batRuns === 1],
    [/\b(wicket|out|bowled|caught|lbw|stumped|dismissed|departs|gone|removes|falls)\b/i, wicket !== null],
    [/\bbowled\b/i, wicket?.type === 'BOWLED'],
    [/\bcaught\b/i, wicket?.type === 'CAUGHT'],
    [/\b(dot|nothing|no runs?|quiet)\b/i, totalRuns === 0],
    [/\bwides?\b/i, extra?.type === 'WIDE'],
    [/\bno-?ball\b/i, extra?.type === 'NO_BALL'],
    [/\bleg\b/i, extra?.type === 'LEG_BYE' || wicket?.type === 'LBW'],
    [/\bbyes?\b/i, extra?.type === 'BYE' || extra?.type === 'LEG_BYE'],
    [/\bfree[- ]hit\b/i, ball.freeHit],
    [/\b(wins?|won|end|ends)\b/i, ball.events.inningsEnd],
  ];
}

/** "bowls a no run", "hits a 2 runs": true, but not English. ("a no-ball" is fine.) */
const BAD_ARTICLE = /\ban? (no\b(?![- ]?ball)|nothing\b|\d+ (runs|byes|wides|leg byes)\b)/i;

const wordsIn = (text: string): string[] => text.toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu) ?? [];

/** Why an AI line cannot be used, or null when everything it says is backed by the facts of the ball. */
export function problemWith(text: string, ball: BallDTO): string | null {
  const facts = factsOf(ball);
  const known = new Set(wordsIn(Object.values(facts).join(' ')));
  const batter = new Set(wordsIn(facts.batter));
  const bowler = new Set(wordsIn(facts.bowler));
  const words = wordsIn(text.replace(/['’]s\b/g, ''));

  const newWord = words.find((w) => !known.has(w) && !VOCABULARY.has(w));
  if (newWord) return `says "${newWord}", which is not in the facts`;
  if (/[^\p{L}\p{N}\s.,!'’:;/–—-]/u.test(text)) return 'unexpected characters';
  if (BAD_ARTICLE.test(text)) return 'broken grammar';
  if (words.length < 3 || words.length > MAX_WORDS) return 'wrong length';
  if (!words.some((w) => batter.has(w) || bowler.has(w))) return 'names nobody';
  if (!onlyKnownNumbers(text, facts)) return 'number that is not in the facts';
  if (claims(ball).some(([claim, isTrue]) => !isTrue && claim.test(text))) return 'wrong outcome';
  if (ball.wicket && !/\b(wicket|out|bowled|caught|lbw|stumped|dismissed|departs|gone|removes|falls)\b/i.test(text)) return 'wicket missing';
  // "off Desai" or "to Rao" would swap the two, except in "Desai falls to Rao"
  const bowlersWicket = ball.wicket?.creditedToBowler ?? false;
  const swapped = words.some((w, i) => {
    const next = words[i + 1] ?? '';
    return (w === 'off' && batter.has(next)) || (w === 'to' && bowler.has(next) && !bowlersWicket);
  });
  return swapped ? 'batter and bowler swapped' : null;
}

const Lines = z.object({ lines: z.array(z.object({ id: z.number(), text: z.string() })) });

const SYSTEM = `You write live cricket commentary in English. For every ball you get a few facts. Write ONE sentence per ball, at most 18 words, present tense, lively and varied.
Say who did what and clearly what the result was. Use the given names and numbers exactly as they are.
You do not know the shot, the kind of delivery, where the ball went, the fielders, the ground or any statistics.
So use ONLY the words in the facts and these words; a sentence with any other word is thrown away:
${[...VOCABULARY].join(' ')}
"no run" means that no run was scored: write "no run for Rao" or "Desai keeps it quiet", never "a no run".
Use an exclamation mark only for a FOUR, a SIX or a wicket.
Answer with JSON: {"lines":[{"id":<id of the ball>,"text":"<sentence>"}]}, one entry for every ball.`;

/**
 * One request for several balls, because the free AI quota counts requests. Returns the lines that passed
 * the check, by seq; the caller uses the template for the others. Throws AiUnavailableError without an answer.
 */
export async function writeCommentary(llm: LlmProvider, balls: BallDTO[]): Promise<Map<number, string>> {
  const answer = await completeJson(llm, Lines, {
    tier: 'bulk',
    system: SYSTEM,
    user: JSON.stringify(balls.map((ball, id) => ({ id, ...factsOf(ball) }))),
    maxTokens: 200 + balls.length * 60,
    temperature: 0.8,
    timeoutMs: 8000,
  });
  const lines = new Map<number, string>();
  for (const { id, text } of answer?.lines ?? []) {
    const ball = balls[id];
    if (!ball) continue;
    const problem = problemWith(text, ball);
    if (problem) logger.info({ seq: ball.seq, text, problem }, 'commentary_rejected');
    else lines.set(ball.seq, text.trim());
  }
  return lines;
}
