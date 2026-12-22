import { describe, expect, it } from 'vitest';
import type { LlmProvider } from '../../src/ai/provider';
import { createGame, nextDelivery } from '../../src/cricket/engine';
import { inningsFacts, type SummaryBall } from '../../src/modules/summary/facts';
import { problemWith, templateSummary, writeSummary } from '../../src/modules/summary/write';
import { twoTeams } from '../helpers/teams';

/** Plays a whole game in memory and returns the snapshot and the balls of one innings. */
function play(seed: number, number: 1 | 2) {
  let state = createGame(twoTeams(), seed);
  const balls: SummaryBall[] = [];
  for (let seq = 1; state.status === 'LIVE'; seq += 1) {
    const { state: next, delivery: d } = nextDelivery(state);
    state = next;
    if (d.innings !== number) continue;
    balls.push({ ...d, seq, overEnd: d.events.overEnd, isWicket: d.wicket !== null, wicketType: d.wicket?.type ?? null });
  }
  return { state, balls, facts: inningsFacts(state, number, balls), inn: state.innings[number - 1]! };
}

describe('the facts of an innings', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('game %i: totals and evidence agree with the balls', (seed) => {
    const { facts, balls, inn } = play(seed, seed % 2 === 0 ? 2 : 1);
    expect(facts.headline).toContain(inn.wickets === 10 ? `made ${inn.runs} all out` : `made ${inn.runs}/${inn.wickets}`);
    expect(facts.highlights.length).toBeGreaterThanOrEqual(3);
    expect(new Set(facts.highlights.map((h) => h.id)).size).toBe(facts.highlights.length);

    const perOver = new Map<number, number>();
    for (const b of balls) perOver.set(b.over, (perOver.get(b.over) ?? 0) + b.totalRuns);
    const big = facts.highlights.find((h) => h.id === 'BIG_OVER')!;
    const most = Math.max(...perOver.values());
    expect(big.text).toContain(`went for ${most} run`);

    const top = Math.max(...Object.values(inn.batters).map((b) => b.runs));
    expect(facts.highlights[0]!.text).toContain(`made ${top} off`);

    const seqs = new Set(balls.map((b) => b.seq));
    for (const h of facts.highlights) for (const seq of h.evidenceSeqs) expect(seqs.has(seq)).toBe(true);
  });
});

describe('the check of the AI answer', () => {
  const { facts } = play(7, 1);
  const ids = facts.highlights.map((h) => h.id);
  const good = { summary: facts.headline, highlightIds: ids.slice(0, 3) };

  it('accepts three different known highlights with a grounded text', () => {
    expect(problemWith(good, facts)).toBeNull();
    expect(problemWith({ ...good, summary: templateSummary(facts).summary }, facts)).toBeNull();
  });

  it.each([
    ['two highlights', { ...good, highlightIds: ids.slice(0, 2) }],
    ['four highlights', { ...good, highlightIds: ids.slice(0, 4) }],
    ['the same one twice', { ...good, highlightIds: [ids[0]!, ids[0]!, ids[1]!] }],
    ['an unknown id', { ...good, highlightIds: [ids[0]!, ids[1]!, 'HAT_TRICK'] }],
    ['an invented number', { ...good, summary: `${facts.headline} They hit 999 boundaries.` }],
    ['an invented name', { ...good, summary: `${facts.headline} A great day for Tendulkar.` }],
    ['more than 60 words', { ...good, summary: 'good '.repeat(61) }],
    ['no text', { ...good, summary: ' ' }],
  ])('rejects %s', (_what, answer) => {
    expect(problemWith(answer, facts)).not.toBeNull();
  });

  it('rejects the runs of one player next to the name of another', () => {
    const [batter, bowler] = facts.highlights;
    const runs = batter!.text.match(/made (\d+) off/)![1]!;
    const bowlerName = bowler!.text.split(' took ')[0]!;
    expect(problemWith({ ...good, summary: `${bowlerName} made ${runs}.` }, facts)).toBe('number that does not belong there');
  });

  it('falls back to the template with 3 highlights when the AI is wrong or down', async () => {
    const wrong: LlmProvider = { complete: async () => JSON.stringify({ ...good, highlightIds: ['x', 'y', 'z'] }) };
    const down: LlmProvider = { complete: () => Promise.reject(new Error('quota')) };
    for (const llm of [wrong, down]) {
      const result = await writeSummary(llm, facts);
      expect(result).toEqual(templateSummary(facts));
      expect(result.highlights).toHaveLength(3);
    }
  });
});
