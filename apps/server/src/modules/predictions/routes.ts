import { Router } from 'express';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { MatchParams } from '../matches/schemas';
import { getLeaderboard } from './leaderboard';
import { HistoryQuery, PredictionBody } from './schemas';
import { createPrediction, getWindow, myPredictions } from './service';

/** Mounted under /api/matches. */
export const predictionsRouter = Router();

predictionsRouter.post('/:id/predictions', requireAuth, async (req, res) => {
  const { id } = MatchParams.parse(req.params);
  const prediction = await createPrediction(req.user!.id, id, PredictionBody.parse(req.body));
  res.status(201).json({ prediction });
});

predictionsRouter.get('/:id/predictions/me', requireAuth, async (req, res) => {
  const { id } = MatchParams.parse(req.params);
  const { scope } = HistoryQuery.parse(req.query);
  res.json({ predictions: await myPredictions(req.user!.id, id, scope) });
});

predictionsRouter.get('/:id/predictions/window', async (req, res) => {
  const { id } = MatchParams.parse(req.params);
  res.json({ window: await getWindow(id) });
});

predictionsRouter.get('/:id/leaderboard', optionalAuth, async (req, res) => {
  const { id } = MatchParams.parse(req.params);
  const match = await prisma.match.findUnique({ where: { id }, select: { id: true } });
  if (!match) throw notFound(`Match ${id} not found`);
  res.json(await getLeaderboard(id, req.user?.id));
});
