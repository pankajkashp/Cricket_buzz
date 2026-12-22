import type { LlmProvider } from '../../ai/provider';
import { onlyKnownNumbers, unknownNames } from '../../ai/verify';
import { logger } from '../../lib/logger';
import type { Result } from './queries';

const SYSTEM = `You reword one answer for a cricket fan. Make it friendly and natural, in English, one or two short sentences.
Keep the meaning (if someone is the TOP scorer, say so) and every name and number exactly as given. Add nothing that is not in the facts: no opinions, no comparisons, no extra statistics.
Answer with the sentence only.`;

const MAX_LENGTH = 300;
const digitsIn = (text: string): string[] => text.match(/\p{Nd}+(?:\.\p{Nd}+)?/gu) ?? [];

/** Words that carry the point of an answer: "45 runs" alone does not answer "who is the top scorer". */
const KEY_WORDS = /\b(top|most|best|last|need|not|out|economical|per over|together)\b/gi;

/** True when the reworded answer says nothing new and still contains every fact the original states. */
export function isGrounded(text: string, { text: draft, facts }: Result): boolean {
  const source = `${draft} ${JSON.stringify(facts)}`;
  const kept = digitsIn(text);
  const people = Object.values(facts).filter((v) => typeof v === 'string' && /^\p{Lu}\p{Ll}+ \p{Lu}/u.test(v)) as string[];
  return (
    text.length > 0 &&
    text.length <= MAX_LENGTH &&
    !/[\p{Cc}<>]/u.test(text) &&
    onlyKnownNumbers(text, source) &&
    unknownNames(text, source).length === 0 &&
    digitsIn(draft).every((n) => kept.includes(n)) &&
    (draft.match(KEY_WORDS) ?? []).every((w) => text.toLowerCase().includes(w.toLowerCase())) &&
    people.every((name) => text.includes(name))
  );
}

/** Lets the AI reword the answer; anything that fails the check is thrown away and the code's own text is used. */
export async function phrase(llm: LlmProvider, result: Result): Promise<string> {
  if (result.exact) return result.text;
  try {
    const text = await llm.complete({
      tier: 'bulk', // only cosmetic, so it must not use up the requests that understand questions
      system: SYSTEM,
      user: JSON.stringify({ answer: result.text, facts: result.facts }),
      maxTokens: 400,
      temperature: 0.4,
      timeoutMs: 3000,
    });
    if (isGrounded(text, result)) return text;
    logger.warn({ rejected: text }, 'ask_answer_rejected');
  } catch (err) {
    logger.warn({ reason: err instanceof Error ? err.message : 'unknown' }, 'ask_phrase_fallback');
  }
  return result.text;
}
