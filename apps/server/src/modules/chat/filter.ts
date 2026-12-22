import { PATTERNS, STEMS, WORDS, type Category } from './lexicon';

const LEET: Record<string, string> = { '@': 'a', '4': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', $: 's', '5': 's', '7': 't' };

/** Undoes the usual tricks for hiding a bad word, so the lists only need its normal spelling. */
export function normalise(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f\p{Cf}]/gu, '') // accents and invisible characters (Hindi vowel signs stay)
      .normalize('NFKC')
      .toLowerCase()
      // "sh1t" → "shit": only next to a letter, so scores like "154-3" stay numbers
      .replace(/(?<=\p{L})[@4310$57!](?=[\p{L}@4310$57!])|[@4310$57](?=\p{L})/gu, (c) => LEET[c] ?? c)
      .replace(/(?<=[\p{L}\p{M}])[*_.\-'’]+(?=[\p{L}\p{M}])/gu, '') // "f*ck", "f.u.c.k", "you're"
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      // "f u c k" → "fuck": three or more single letters in a row
      .replace(/(?<![\p{L}\p{M}\p{N}])(?:\p{L} ){2,}\p{L}(?![\p{L}\p{M}\p{N}])/gu, (s) => s.replaceAll(' ', ''))
      .trim()
  );
}

// The lists go through the same normalisation, so both sides use the same Hindi spelling (e.g. ड़).
const wordCategory = new Map(
  Object.entries(WORDS).flatMap(([category, words]) => words.map((w) => [normalise(w), category as Category] as const)),
);
const stems = STEMS.map(normalise);

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+\.\p{L}{2,}/u;
const PHONE = /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)|\+\d{1,3}[\s-]?\d{8,12}(?!\d)/;
const LINK = /https?:\/\/|www\./gi;
const MAX_LINKS = 3;
const SAME_WORD_5_TIMES = /(?<!\S)(\S+)(?: \1){4,}(?!\S)/u;

/** The fast, offline check. Returns the reason to block, or null when nothing was found. */
export function findAbuse(text: string): Category | null {
  if (EMAIL.test(text) || PHONE.test(text)) return 'personal_info';
  if ((text.match(LINK) ?? []).length > MAX_LINKS) return 'spam';

  const plain = normalise(text);
  if (SAME_WORD_5_TIMES.test(plain)) return 'spam';

  // "fuuuuck": try long runs of a letter shortened to one and to two letters ("asssshole" needs two).
  for (const variant of [plain, plain.replace(/(\p{L})\1{2,}/gu, '$1'), plain.replace(/(\p{L})\1{2,}/gu, '$1$1')]) {
    for (const word of variant.split(' ')) {
      const category = wordCategory.get(word);
      if (category) return category;
    }
    if (stems.some((stem) => variant.includes(stem))) return 'abuse';
    for (const [category, pattern] of PATTERNS) if (pattern.test(variant)) return category;
  }
  return null;
}
