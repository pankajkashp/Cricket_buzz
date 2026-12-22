export type Player = { id: string; name: string };
export type Resolved = { kind: 'found'; player: Player } | { kind: 'ambiguous'; players: Player[] } | { kind: 'none' };

export const plain = (s: string) =>
  s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

/** Number of single-letter edits between two words. */
export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length]!;
}

/** Short names allow fewer typos, otherwise "Rao" would match "Rana" and "Roy". */
const close = (a: string, b: string) => editDistance(a, b) <= (Math.min(a.length, b.length) <= 5 ? 1 : 2);

/**
 * Finds the player a fan means, from exact to fuzzy: full name, one part of it, initial + surname, small typos.
 * The first rule with a match decides. Two matches = ask the fan; none = we do not guess.
 */
export function resolvePlayer(input: string, roster: Player[]): Resolved {
  const wanted = plain(input);
  if (!wanted) return { kind: 'none' };
  const rules: ((name: string, parts: string[]) => boolean)[] = [
    (name) => name === wanted,
    (_name, parts) => parts.includes(wanted),
    (_name, parts) => `${parts[0]![0]} ${parts.at(-1)}` === wanted,
    (name, parts) => close(name, wanted) || (!wanted.includes(' ') && parts.some((part) => close(part, wanted))),
  ];
  for (const rule of rules) {
    const players = roster.filter((p) => rule(plain(p.name), plain(p.name).split(' ')));
    if (players.length === 1) return { kind: 'found', player: players[0]! };
    if (players.length > 1) return { kind: 'ambiguous', players };
  }
  return { kind: 'none' };
}
