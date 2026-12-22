import { sendNotification } from 'web-push';
import { templateLine } from '../../ai/commentary';
import type { BallDTO } from '../../cricket/ballDto';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import type { Subscription } from './schemas';
import { vapidKeys } from './vapid';

const MAX_DEVICES = 5; // per fan; the oldest one goes
const PARALLEL = 20;
const TTL_SECONDS = 60; // a wicket is no news after a minute

/** The endpoint is unique: when another fan signs in on the same browser, the alerts of that browser move to them. */
export async function subscribe(userId: string, { endpoint, keys }: Subscription): Promise<void> {
  const data = { userId, p256dh: keys.p256dh, auth: keys.auth };
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  const extra = await prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: MAX_DEVICES, select: { id: true } });
  await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((s) => s.id) } } });
}

/** Only the owner can remove a subscription. */
export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

export type Send = (subscription: Subscription, payload: string) => Promise<unknown>;

const sendWithWebPush: Send = (subscription, payload) => {
  const { publicKey, privateKey } = vapidKeys();
  return sendNotification(subscription, payload, {
    TTL: TTL_SECONDS,
    urgency: 'high',
    timeout: 5000,
    vapidDetails: { subject: 'https://krikbuzz-live-wdc8.onrender.com', publicKey, privateKey },
  });
};

/**
 * Tells every subscribed browser about a wicket, 20 at a time. Called by the one server that bowled the ball.
 * 404 and 410 mean that the browser is gone for good, so we forget it. Other errors are only logged.
 */
export async function sendWicketAlert(ball: BallDTO, send: Send = sendWithWebPush): Promise<void> {
  const subscriptions = await prisma.pushSubscription.findMany();
  const { score, wicket } = ball;
  const payload = JSON.stringify({
    title: `WICKET! ${wicket!.playerOut.name}, ${score.runs}/${score.wickets}`,
    body: templateLine(ball),
    url: `/match/${ball.matchId}`,
  });
  const gone: string[] = [];
  for (let i = 0; i < subscriptions.length; i += PARALLEL) {
    await Promise.all(
      subscriptions.slice(i, i + PARALLEL).map(async ({ id, endpoint, p256dh, auth }) => {
        try {
          await send({ endpoint, keys: { p256dh, auth } }, payload);
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(id);
          else logger.warn({ status }, 'push_failed');
        }
      }),
    );
  }
  if (gone.length > 0) await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
}
