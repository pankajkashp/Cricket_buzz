import { templateLine } from '../../ai/commentary';
import type { LlmProvider } from '../../ai/provider';
import { notFound } from '../../lib/errors';
import { enforce, type SlidingWindow } from '../../lib/slidingWindow';
import { loadBallsBySeqs } from '../matches/balls';
import { phrase } from './answer';
import { classify } from './classify';
import { loadContext, runQuery } from './queries';

export const ASK_LIMIT = 10;
export const ASK_WINDOW_MS = 60_000;
const MAX_EVIDENCE = 5;

export type AskDeps = { llm: LlmProvider; askLimiter: SlidingWindow };

/**
 * question → intent (AI) → fixed query on our data (code) → wording (AI, checked) → answer.
 * The AI never sees the database and every number comes from the query.
 */
export async function ask(deps: AskDeps, matchId: string, asker: string, question: string) {
  const context = await loadContext(matchId);
  if (!context) throw notFound(`Match ${matchId} not found or not started`);
  await enforce(deps.askLimiter, asker, 'You are asking too fast');

  const q = await classify(deps.llm, question, context.roster);
  const result = runQuery(context, q);
  const [answer, balls] = await Promise.all([
    phrase(deps.llm, result),
    loadBallsBySeqs(matchId, result.evidence.slice(-MAX_EVIDENCE)),
  ]);
  return {
    answer,
    intent: q.intent,
    facts: result.facts,
    evidence: balls.map((b) => ({ seq: b.seq, over: b.score.overs, text: templateLine(b) })),
  };
}
