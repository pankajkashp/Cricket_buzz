/**
 * Asks the real AI for the summaries of a few simulated innings and prints what it wrote and what the check said.
 *   npx tsx test/live/summary-eval.ts [how many, default 5]      (uses the keys in .env and the free quota)
 */
import 'dotenv/config';
import { createLlm } from '../../src/ai';
import { config } from '../../src/config';
import { createGame, nextDelivery } from '../../src/cricket/engine';
import { inningsFacts, type SummaryBall } from '../../src/modules/summary/facts';
import { templateSummary, writeSummary } from '../../src/modules/summary/write';
import { twoTeams } from '../helpers/teams';

async function main() {
  const llm = createLlm(config);
  const count = Number(process.argv[2] ?? 5);
  let fromAi = 0;
  for (let seed = 1; seed <= count; seed += 1) {
    const number = seed % 2 === 0 ? 2 : 1;
    let state = createGame(twoTeams(), seed);
    const balls: SummaryBall[] = [];
    for (let seq = 1; state.status === 'LIVE'; seq += 1) {
      const { state: next, delivery: d } = nextDelivery(state);
      state = next;
      if (d.innings === number) balls.push({ ...d, seq, overEnd: d.events.overEnd, isWicket: d.wicket !== null, wicketType: d.wicket?.type ?? null });
    }
    const facts = inningsFacts(state, number, balls);
    const result = await writeSummary(llm, facts);
    const ai = result.summary !== templateSummary(facts).summary;
    if (ai) fromAi += 1;
    console.log(`\n${ai ? 'AI' : 'TEMPLATE'}: ${result.summary}\n  ${result.highlights.map((h) => h.text).join('\n  ')}`);
  }
  console.log(`\n${fromAi} of ${count} written by the AI`);
}

void main();
