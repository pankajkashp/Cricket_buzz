import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import { notFound } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { sharedAnswer } from '../../lib/sharedAnswer';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { getSummaries } from '../summary/service';
import type { SimulatorLoop } from '../../simulator/loop';
import { BallsQuery, CommentaryQuery, MatchParams, SimulateBody } from './schemas';
import { getBallsSince, getCommentarySince, getMatch, getMatchOr404, getMatchState, getOvers, getSwing, listMatches, matchVersion, streamBallsSince } from './service';

/** The answers that every open page loads again after an over. */
const stateText = sharedAnswer(matchVersion, getMatchState);
const oversText = sharedAnswer(matchVersion, async (id) => ({ overs: await getOvers(id) }));
const swingText = sharedAnswer(matchVersion, getSwing);

export function matchesRouter(simulator: SimulatorLoop) {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json({ matches: await listMatches() });
  });

  router.get('/:id', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    res.json(await getMatch(id));
  });

  router.get('/:id/state', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    res.type('json').send(await stateText(id));
  });

  router.get('/:id/balls', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { since, limit } = BallsQuery.parse(req.query);
    if (limit) {
      res.json(await getBallsSince(id, since, limit));
      return;
    }
    await getMatchOr404(id);
    res.type('json');
    // From here on the status is sent. If the client leaves or the database fails, pipeline closes the connection.
    await pipeline(Readable.from(streamBallsSince(id, since)), res).catch((err) => logger.warn({ err, id }, 'balls answer cut off'));
  });

  router.get('/:id/overs', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    res.type('json').send(await oversText(id));
  });

  // The chance to win after every ball, and the 3 balls that moved it most.
  router.get('/:id/swing', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    res.type('json').send(await swingText(id));
  });

  router.get('/:id/summaries', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    res.json({ summaries: await getSummaries(id) });
  });

  // Stored commentary lines, for a client that loads the page in the middle of a match.
  router.get('/:id/commentary', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { since, limit } = CommentaryQuery.parse(req.query);
    res.json({ commentary: await getCommentarySince(id, since, limit) });
  });

  // Admin only: the role is re-read from the DB by requireAuth on every request.
  router.post('/:id/simulate', requireAuth, requireRole('ADMIN'), async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { action } = SimulateBody.parse(req.body ?? {});
    if (id !== simulator.matchId) throw notFound(`Match ${id} is not simulated`);

    if (action === 'step') await simulator.step();
    if (action === 'pause') await simulator.pause();
    if (action === 'resume') await simulator.resume();
    if (action === 'reset') await simulator.reset();

    const match = await prisma.match.findUniqueOrThrow({ where: { id }, select: { lastSeq: true, status: true } });
    res.json({ ok: true, action, lastSeq: match.lastSeq, status: match.status });
  });

  return router;
}
