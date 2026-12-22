import type { LlmProvider } from '../../ai/provider';
import { templateLine } from '../../ai/commentary';
import type { GameState } from '../../cricket/types';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import type { Bus } from '../../realtime/bus';
import { loadBallsBySeqs } from '../matches/balls';
import { inningsFacts, type Highlight } from './facts';
import { templateSummary, writeSummary } from './write';

const SHOWN = 3; // the innings before this one, and the two of the previous game at the most

/**
 * Writes the summary of every finished innings of this game and the previous one that has none yet, then tells the fans.
 * Looking for "finished without a summary" instead of keeping a job: after a crash the next call simply finds it again.
 * inningsId is unique, so two servers doing this at the same moment still store (and announce) one summary.
 */
export async function summariseInnings(matchId: string, bus: Bus, llm: LlmProvider | null): Promise<void> {
  const newest = await prisma.game.findFirst({ where: { matchId }, orderBy: { number: 'desc' }, select: { number: true } });
  if (!newest) return;
  const open = await prisma.innings.findMany({
    where: { game: { matchId, number: { gte: newest.number - 1 } }, status: 'COMPLETED', summary: null, balls: { some: {} } },
    include: { game: { select: { state: true } }, balls: { orderBy: { seq: 'asc' } } },
  });
  for (const innings of open) {
    const facts = inningsFacts(innings.game.state as unknown as GameState, innings.number, innings.balls);
    const { summary, highlights } = llm ? await writeSummary(llm, facts) : templateSummary(facts);
    const { count } = await prisma.inningsSummary.createMany({ data: { inningsId: innings.id, summary, highlights }, skipDuplicates: true });
    if (count > 0) bus.publish(`match:${matchId}`, { type: 'innings_summary', gameId: innings.gameId, innings: innings.number, summary, highlights });
  }
}

/** The newest summaries, newest first, each with exactly 3 highlights and the balls that prove them. */
export async function getSummaries(matchId: string) {
  if (!(await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } }))) throw notFound(`Match ${matchId} not found`);
  const rows = await prisma.inningsSummary.findMany({
    where: { innings: { game: { matchId } } },
    orderBy: [{ innings: { game: { number: 'desc' } } }, { innings: { number: 'desc' } }],
    take: SHOWN,
    include: { innings: { include: { game: { include: { teamA: true, teamB: true } } } } },
  });
  const highlights = rows.map((r) => r.highlights as unknown as Highlight[]);
  const balls = await loadBallsBySeqs(matchId, highlights.flat().flatMap((h) => h.evidenceSeqs));
  return rows.map(({ innings, summary }, i) => {
    const { game } = innings;
    const team = [game.teamA, game.teamB].find((t) => t.id === innings.battingTeamId)!;
    return {
      gameId: game.id,
      innings: innings.number,
      team: { id: team.id, name: team.name, colour: team.colour },
      score: `${innings.runs}-${innings.wickets}`,
      summary,
      highlights: highlights[i]!.map((h) => ({
        text: h.text,
        evidence: balls.filter((b) => h.evidenceSeqs.includes(b.seq)).map((b) => ({ seq: b.seq, over: b.score.overs, text: templateLine(b) })),
      })),
    };
  });
}
