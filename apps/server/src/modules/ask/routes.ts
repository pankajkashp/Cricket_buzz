import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth } from '../../middleware/auth';
import { MatchParams } from '../matches/schemas';
import { ask, type AskDeps } from './service';

const AskBody = z.object({
  question: z
    .string()
    .max(300)
    .transform((s) => s.replace(/\p{Cc}/gu, ' ').trim())
    .pipe(z.string().min(1, 'Ask a question first')),
});

/** Mounted under /api/matches. Open to everyone; limited per user, or per IP without a login. */
export function askRouter(deps: AskDeps) {
  const router = Router();
  router.post('/:id/ask', optionalAuth, async (req, res) => {
    const { id } = MatchParams.parse(req.params);
    const { question } = AskBody.parse(req.body);
    res.json(await ask(deps, id, req.user ? `user:${req.user.id}` : `ip:${req.ip}`, question));
  });
  return router;
}
