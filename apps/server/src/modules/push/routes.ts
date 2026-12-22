import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { SubscribeBody, UnsubscribeBody } from './schemas';
import { subscribe, unsubscribe } from './service';
import { vapidKeys } from './vapid';

export const pushRouter = Router();

pushRouter.get('/public-key', (_req, res) => {
  res.json({ publicKey: vapidKeys().publicKey });
});

pushRouter.post('/subscribe', requireAuth, async (req, res) => {
  await subscribe(req.user!.id, SubscribeBody.parse(req.body));
  res.status(201).json({ ok: true });
});

pushRouter.delete('/subscribe', requireAuth, async (req, res) => {
  await unsubscribe(req.user!.id, UnsubscribeBody.parse(req.body).endpoint);
  res.json({ ok: true });
});
