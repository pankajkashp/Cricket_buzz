import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { testApp } from '../helpers/app';
import { createUser, resetDb, seedDemo } from '../helpers/db';

const { app } = testApp();

beforeEach(async () => {
  await resetDb();
  await seedDemo();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('hostile input never causes a 500', () => {
  it.each([
    "/api/matches/demo'%20OR%201=1--/balls",
    '/api/matches/%00/balls',
    '/api/matches/..%2f..%2fetc%2fpasswd',
    '/api/matches/demo/balls?since=99999999999',
    "/api/matches/demo/balls?since=0;DROP%20TABLE%20%22Ball%22",
    '/api/matches/demo/balls?since=1&since=2',
    '/api/matches/%E0%A4%A',
  ])('GET %s → 400', async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.objectContaining({ code: expect.any(String), message: expect.any(String) }));
  });

  it.each([
    ['a NUL byte in the name', { email: 'a@example.com', password: 'strong-pass-1', name: 'a\u0000b' }],
    ['objects instead of strings', { email: { $ne: null }, password: { $ne: null }, name: 'x' }],
    ['an array body', []],
  ])('signup with %s → 400', async (_name, body) => {
    expect((await request(app).post('/api/auth/signup').send(body)).status).toBe(400);
  });

  it('signup accepts Hindi names', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'h@example.com', password: 'strong-pass-1', name: 'पंकज' });
    expect(res.status).toBe(201);
  });
});

describe('accounts', () => {
  it('rejects a forged token: alg "none" and a wrong secret', async () => {
    const admin = await createUser({ email: 'admin@example.com', password: 'strong-pass-1', role: 'ADMIN' });
    const claims = { subject: admin.id, issuer: 'krikbuzz' };
    const none = jwt.sign({ role: 'ADMIN' }, '', { ...claims, algorithm: 'none' });
    const wrongSecret = jwt.sign({ role: 'ADMIN' }, 'x'.repeat(40), claims);
    for (const token of [none, wrongSecret]) {
      const res = await request(app).post('/api/matches/demo/simulate').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    }
  });

  it('blocks password guessing after 10 failures, for that account only', async () => {
    await createUser({ email: 'victim@example.com', password: 'strong-pass-1' });
    await createUser({ email: 'other@example.com', password: 'strong-pass-1' });
    const login = (email: string, password: string) => request(app).post('/api/auth/login').send({ email, password });
    for (let i = 0; i < 10; i += 1) expect((await login('victim@example.com', `guess-${i}`)).status).toBe(401);
    expect((await login(' VICTIM@example.com', 'guess-11')).status).toBe(429);
    expect((await login('other@example.com', 'strong-pass-1')).status).toBe(200);
  });

  it('no response ever contains a password hash', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'p@example.com', password: 'strong-pass-1', name: 'P' });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);
  });
});

it('sends the protective headers and hides the framework', async () => {
  const res = await request(app).get('/api/matches');
  expect(res.headers['content-security-policy']).toBeDefined();
  expect(res.headers['strict-transport-security']).toBeDefined();
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['x-powered-by']).toBeUndefined();
});

it('every table has row level security, so the Supabase REST API cannot read it', async () => {
  const open = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`;
  expect(open).toEqual([]);
});

it('rate limits count the real client behind our 3 proxies, and a faked X-Forwarded-For changes nothing', async () => {
  const { app } = testApp();
  const left = async (forwardedFor: string) => {
    const res = await request(app).get('/api/matches').set('X-Forwarded-For', forwardedFor);
    return Number(/remaining=(\d+)/.exec(res.headers.ratelimit as string)![1]);
  };
  const first = await left('203.0.113.7, 104.23.0.1, 10.30.0.1');
  expect(await left('1.1.1.1, 203.0.113.7, 172.71.0.9, 10.24.0.5')).toBe(first - 1); // same fan, faked address, other proxies
  expect(await left('203.0.113.8, 104.23.0.1, 10.30.0.1')).toBe(first); // another fan has their own limit
});
