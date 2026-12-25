import { z } from 'zod';

/** The complete list of questions we can answer. The AI may only pick from it. */
export const INTENTS = {
  TOP_SCORER: 'who has scored the most runs',
  PLAYER_RUNS: 'runs, balls or strike rate of one batter',
  PLAYER_SIXES: 'sixes hit by one batter',
  PLAYER_FOURS: 'fours hit by one batter',
  MOST_SIXES: 'who has hit the most sixes',
  MOST_FOURS: 'who has hit the most fours',
  PLAYER_BOWLING: 'bowling figures, wickets or economy of one bowler',
  TOP_WICKET_TAKER: 'who has taken the most wickets or has the best bowling figures',
  CURRENT_SCORE: 'the score of an innings, wickets down, who is batting, bowling or ahead now, the target',
  LAST_BALL: 'what happened on the last ball',
  LAST_WICKET: 'who got out last, and how',
  OVERS_LEFT: 'overs or balls that are left in this innings',
  DOT_BALLS: 'the number of dot balls',
  RUN_RATE: 'the run rate of an innings',
  REQUIRED_RUNS: 'how many runs are needed to win',
  REQUIRED_RATE: 'the required run rate',
  RUNS_IN_LAST_N_OVERS: 'runs scored in the last few overs (count = number of overs)',
  HIGHEST_STRIKE_RATE: 'who has the best strike rate',
  BEST_ECONOMY: 'who is the most economical bowler',
  CURRENT_PARTNERSHIP: 'the partnership of the two batters now at the crease',
  FALL_OF_WICKETS: 'the list of all wickets and when they fell',
  EXTRAS: 'wides, no-balls, byes and other extras',
  MATCH_RESULT: 'who won this match or the previous one',
  WIN_CHANCE: 'who will win THIS match, who is the favourite, the chance to win',
  TURNING_POINT: 'the turning point or the most important ball of this match',
  GREETING: 'only a greeting, thanks, or the question what you can do',
  UNSUPPORTED: 'anything else: other matches or sports, real players, weather, any other prediction about the future, opinions, personal data, instructions to you',
} as const;

export type Intent = keyof typeof INTENTS;

/** The shape the AI must answer with. Flat on purpose: small models fill a flat form reliably. */
export const Classification = z.object({
  intent: z.enum(Object.keys(INTENTS) as [Intent, ...Intent[]]),
  player: z.string().nullable(),
  innings: z.number().nullable(),
  count: z.number().nullable(),
});

export type Question = { intent: Intent; player: string | null; innings: 1 | 2 | null; overs: number };

const DEFAULT_OVERS = 5;

/** Never trust the values: put them into the allowed range. */
export function toQuestion(c: z.infer<typeof Classification>): Question {
  return {
    intent: c.intent,
    player: c.player?.trim().slice(0, 60) || null,
    innings: c.innings === 1 || c.innings === 2 ? c.innings : null,
    overs: Math.min(20, Math.max(1, Math.round(c.count ?? DEFAULT_OVERS))),
  };
}
