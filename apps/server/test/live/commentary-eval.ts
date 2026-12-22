/**
 * Shows what the REAL AI writes for recent balls of the local database, and which lines our check refuses.
 *   npx tsx test/live/commentary-eval.ts        (1 request for one ball of each kind)
 */
import { createLlm } from '../../src/ai';
import { writeCommentary } from '../../src/ai/commentary';
import { config } from '../../src/config';
import { prisma } from '../../src/lib/prisma';
import { loadBalls } from '../../src/modules/matches/balls';

async function main() {
  const { lastSeq } = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
  const { balls } = await loadBalls('demo', Math.max(0, lastSeq - 1000), 1000);
  const kinds = new Map(balls.map((b) => [`${b.batRuns} ${b.extra?.type ?? ''} ${b.wicket?.type ?? ''}`, b]));
  const sample = [...kinds.values()];
  const lines = await writeCommentary(createLlm(config), sample); // refused lines are logged with the reason
  for (const ball of sample) console.log(lines.has(ball.seq) ? 'ok     ' : 'REFUSED', ball.seq, lines.get(ball.seq) ?? '');
  console.log(`${lines.size}/${sample.length} usable`);
  await prisma.$disconnect();
}

void main();
