import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { TEAMS } from '../../server/prisma/seed-data';

/** WCAG 2 contrast ratio of two #rrggbb colours: 1 (the same) to 21 (black on white). */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8');
const block = (selector: string) => {
  const body = css.slice(css.indexOf(`${selector} {`)).split('}')[0]!;
  return Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
};
const night = block(':root');
const themes = { night, day: { ...night, ...block(":root[data-theme='day']") } };

// Everything that is read as text, on every ground it is used on.
const PAIRS = [
  ...['text', 'muted', 'live'].flatMap((ink) => ['bg', 'surface', 'raise'].map((ground) => [ink, ground])),
  ['extra', 'surface'],
  ['bg', 'text'], // section headings
  ['ink', 'amber'],
  ...['live', 'six', 'wkt'].map((fill) => ['on-fill', fill]),
] as [string, string][];

it.each(Object.entries(themes))('every text colour of the %s theme has a contrast of at least 4.5', (_name, colours) => {
  const weak = PAIRS.map(([ink, ground]) => [ink, ground, contrast(colours[ink]!, colours[ground]!)] as const).filter(([, , c]) => !(c >= 4.5));
  expect(weak).toEqual([]);
});

it('white text is readable on every team colour', () => {
  for (const team of TEAMS) expect(contrast('#ffffff', team.colour), team.name).toBeGreaterThanOrEqual(4.5);
});
