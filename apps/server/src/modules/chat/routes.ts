import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { MatchParams } from '../matches/schemas';
import { ChatBody, HistoryQuery } from './schemas';
import { getHistory, postMessage, type ChatDeps } from './service';

/** Mounted under /api/matches. */
export function chatRouter(deps: ChatDeps) {
  const router = Router();

  router.post('/:id/chat', requireAuth, async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { text } = ChatBody.parse(req.body);
    res.status(201).json({ message: await postMessage(deps, req.user!.id, id, text) });
  });

  router.get('/:id/chat', async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { before, limit } = HistoryQuery.parse(req.query);
    res.json({ messages: await getHistory(id, before, limit) });
  });

  return router;
}
