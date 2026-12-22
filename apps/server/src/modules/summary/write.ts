import { z } from 'zod';
import { completeJson } from '../../ai/json';
import type { LlmProvider } from '../../ai/provider';
import { numbersIn, unknownNames } from '../../ai/verify';
import { logger } from '../../lib/logger';
import type { Highlight, InningsFacts } from './facts';

const HIGHLIGHTS = 3;
const MAX_WORDS = 60;

export type Summary = { summary: string; highlights: Highlight[] };

const Answer = z.object({ summary: z.string(), highlightIds: z.array(z.string()) });

const SYSTEM = `You write the summary of one cricket innings for fans, in English.
You get a headline and a list of highlights, each with an id. They are the only things you know.
1. Pick EXACTLY ${HIGHLIGHTS} different highlights that tell the story best and return their ids.
2. Write a lively summary of at most ${MAX_WORDS} words in two or three sentences. Start with the team and its score.
Copy names and numbers exactly, and keep every number with the player or over it belongs to. Add no opinion about pitch, crowd, shots or fielding, and no other statistics.
Answer with JSON: {"summary":"...","highlightIds":["...","...","..."]}`;

/** Always correct: the headline and the first highlights in their fixed order. Used without an AI or when its text fails the check. */
export function templateSummary(facts: InningsFacts): Summary {
  const highlights = facts.highlights.slice(0, HIGHLIGHTS);
  return { summary: [facts.headline, highlights[0]?.text, highlights[1]?.text].filter(Boolean).join(' '), highlights };
}

/** Why an AI answer cannot be used, or null when every name and number in it is backed by the facts. */
export function problemWith(answer: z.infer<typeof Answer>, facts: InningsFacts): string | null {
  const { summary, highlightIds } = answer;
  if (highlightIds.length !== HIGHLIGHTS || new Set(highlightIds).size !== HIGHLIGHTS) return 'not exactly 3 different highlights';
  if (!highlightIds.every((id) => facts.highlights.some((h) => h.id === id))) return 'unknown highlight';
  if (summary.trim().split(/\s+/).length > MAX_WORDS || summary.trim() === '') return 'wrong length';
  if (/[\p{Cc}<>]/u.test(summary)) return 'unexpected characters';

  const lines = facts.highlights.map((h) => h.text);
  const everything = [facts.headline, ...lines].join(' ');
  if (unknownNames(summary, everything).length > 0) return 'name that is not in the facts';
  // Sentence by sentence: next to a player only the numbers of that player (or of the innings) may stand.
  for (const sentence of summary.split(/(?<=[.!?])\s+/)) {
    const words = new Set(sentence.match(/\p{Lu}\p{Ll}+/gu) ?? []);
    const about = lines.filter((line) => (line.match(/\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+/gu) ?? []).some((name) => name.split(' ').some((part) => words.has(part))));
    const known = new Set(numbersIn([facts.headline, ...(about.length > 0 ? about : lines)].join(' ')));
    if (!numbersIn(sentence).every((n) => known.has(n))) return 'number that does not belong there';
  }
  return null;
}

/** The AI chooses 3 of our highlights and writes the summary. Everything it returns is checked; otherwise the template is used. */
export async function writeSummary(llm: LlmProvider, facts: InningsFacts): Promise<Summary> {
  try {
    const answer = await completeJson(llm, Answer, {
      tier: 'bulk',
      system: SYSTEM,
      user: JSON.stringify({ headline: facts.headline, highlights: facts.highlights.map(({ id, text }) => ({ id, text })) }),
      maxTokens: 700,
      temperature: 0.5,
      timeoutMs: 10_000,
    });
    const problem = answer ? problemWith(answer, facts) : 'not the JSON we asked for';
    if (answer && !problem) {
      return { summary: answer.summary.trim(), highlights: answer.highlightIds.map((id) => facts.highlights.find((h) => h.id === id)!) };
    }
    logger.warn({ problem, text: answer?.summary }, 'summary_rejected');
  } catch (err) {
    logger.warn({ reason: err instanceof Error ? err.message : 'unknown' }, 'summary_fallback');
  }
  return templateSummary(facts);
}
