/**
 * The guard against invented numbers, shared by commentary and Ask: collect every number a text mentions,
 * as digits ("54/2", "7.25") or as an English word ("four", "third"), and compare with the numbers in the facts.
 */
const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, century: 100,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  fours: 4, sixes: 6,
};

export function numbersIn(text: string): number[] {
  const digits = text.match(/\p{Nd}+(?:\.\p{Nd}+)?/gu) ?? [];
  const words = (text.toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => Object.hasOwn(WORDS, w));
  return [...digits.map(Number), ...words.map((w) => WORDS[w]!)]; // non-Latin digits become NaN: never allowed
}

/** True when every number in the text is also in the facts. */
export function onlyKnownNumbers(text: string, facts: unknown): boolean {
  const known = new Set(numbersIn(JSON.stringify(facts)));
  return numbersIn(text).every((n) => known.has(n));
}

/** Words with a capital letter that do not start a sentence and are not in `known`: probably an invented name. */
export function unknownNames(text: string, known: string): string[] {
  const allowed = new Set(known.toLowerCase().match(/\p{L}+/gu) ?? []);
  const inside = text.replace(/(^|[.!?:]\s+)["']?\p{L}+/gu, '$1');
  return (inside.match(/\p{Lu}\p{L}+/gu) ?? []).filter((w) => !allowed.has(w.toLowerCase()));
}
