import { createECDH, randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import type { BallDTO } from '../../src/cricket/ballDto';
import { prisma } from '../../src/lib/prisma';
import { signToken } from '../../src/modules/auth/token';
import { sendWicketAlert } from '../../src/modules/push/service';
import { vapidKeys } from '../../src/modules/push/vapid';
import { recordDelivery } from '../../src/simulator/persist';
import { testApp } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';

const { app } = testApp();
let token: string;
let other: string;

const subscription = (path: string, host = 'fcm.googleapis.com') => {
  const browser = createECDH('prime256v1');
  return {
    endpoint: `https://${host}/fcm/send/${path}`,
    keys: { p256dh: browser.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') },
  };
};
const subscribe = (body: object, as = token) => request(app).post('/api/push/subscribe').set('Authorization', `Bearer ${as}`).send(body);

beforeEach(async () => {
  await resetDb();
  await seedDemo();
  const [a, b] = [await createUser({ email: 'a@example.test', password: 'password-1' }), await createUser({ email: 'b@example.test', password: 'password-1' })];
  token = signToken({ sub: a.id, role: 'FAN' });
  other = signToken({ sub: b.id, role: 'FAN' });
});
afterAll(() => prisma.$disconnect());

it('the server key is a valid P-256 key and the same after a restart', async () => {
  const { body } = await request(app).get('/api/push/public-key').expect(200);
  expect(Buffer.from(body.publicKey, 'base64url')).toHaveLength(65);
  expect(vapidKeys().publicKey).toBe(body.publicKey);
  expect(vapidKeys('another secret').publicKey).not.toBe(body.publicKey);
});

it('subscribing needs a login, is idempotent and keeps at most 5 devices per fan', async () => {
  await request(app).post('/api/push/subscribe').send(subscription('x')).expect(401);
  const first = subscription('same');
  await subscribe(first).expect(201);
  await subscribe(first).expect(201);
  expect(await prisma.pushSubscription.count()).toBe(1);
  for (let i = 0; i < 6; i += 1) await subscribe(subscription(`device-${i}`)).expect(201);
  expect(await prisma.pushSubscription.count()).toBe(5);
});

it.each([
  ['our own network', 'http://127.0.0.1:4000/api/matches'],
  ['cloud metadata', 'https://169.254.169.254/latest/meta-data'],
  ['a look-alike host', 'https://fcm.googleapis.com.evil.test/x'],
  ['a login part', 'https://fcm.googleapis.com@evil.test/x'],
  ['another port', 'https://fcm.googleapis.com:8443/x'],
])('refuses an endpoint on %s', async (_what, endpoint) => {
  await subscribe({ ...subscription('x'), endpoint }).expect(400);
  expect(await prisma.pushSubscription.count()).toBe(0);
});

it('nobody can switch off the alerts of another fan', async () => {
  const mine = subscription('mine');
  await subscribe(mine).expect(201);
  const remove = (as: string) => request(app).delete('/api/push/subscribe').set('Authorization', `Bearer ${as}`).send({ endpoint: mine.endpoint });
  await remove(other).expect(200);
  expect(await prisma.pushSubscription.count()).toBe(1);
  await remove(token).expect(200);
  expect(await prisma.pushSubscription.count()).toBe(0);
});

it('a wicket goes once to every browser; browsers that are gone are forgotten, others stay', async () => {
  for (const name of ['ok', 'gone', 'busy']) await subscribe(subscription(name)).expect(201);
  let ball: BallDTO = await recordDelivery('demo');
  while (!ball.wicket) ball = await recordDelivery('demo');
  const sent: string[] = [];
  await sendWicketAlert(ball, async ({ endpoint }, payload) => {
    sent.push(endpoint.split('/').at(-1)!);
    expect(JSON.parse(payload)).toMatchObject({ title: expect.stringContaining(ball.wicket!.playerOut.name), url: '/match/demo' });
    if (endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    if (endpoint.endsWith('busy')) throw Object.assign(new Error('busy'), { statusCode: 503 });
  });
  expect(sent.sort()).toEqual(['busy', 'gone', 'ok']);
  const left = await prisma.pushSubscription.findMany({ select: { endpoint: true } });
  expect(left.map((s) => s.endpoint.split('/').at(-1)).sort()).toEqual(['busy', 'ok']);
});
