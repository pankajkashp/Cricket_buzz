import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { createUser, resetDb } from '../helpers/db';

const app = createApp();

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const fan = { email: 'fan@example.com', password: 'strong-pass-1', name: 'Fan One' };

describe('POST /api/auth/signup', () => {
  it('creates a fan and returns { token, user } without the password hash', async () => {
    const res = await request(app).post('/api/auth/signup').send(fan);
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({ id: expect.any(String), email: fan.email, name: fan.name, role: 'FAN' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
  });

  it('normalises the email (trim + lowercase)', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...fan, email: '  FAN@Example.COM ' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('fan@example.com');
  });

  it('ignores "role": "ADMIN" in the body and still creates a FAN', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...fan, role: 'ADMIN' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('FAN');
    const row = await prisma.user.findUniqueOrThrow({ where: { email: fan.email } });
    expect(row.role).toBe('FAN');
  });

  it('returns 409 EMAIL_TAKEN for a duplicate email', async () => {
    await request(app).post('/api/auth/signup').send(fan);
    const res = await request(app).post('/api/auth/signup').send(fan);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'EMAIL_TAKEN', message: expect.any(String) } });
  });

  it('returns 400 with the error shape for an invalid body', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['email', 'password', 'name']));
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await request(app).post('/api/auth/signup').send(fan);
  });

  it('returns 200 { token, user } for the right password', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: fan.email, password: fan.password });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({ email: fan.email, role: 'FAN' });
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ email: fan.email, password: 'wrong-pass-1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'whatever-1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('Bearer auth and roles', () => {
  async function tokenFor(role: 'FAN' | 'ADMIN') {
    const email = `${role.toLowerCase()}@example.com`;
    await createUser({ email, password: 'strong-pass-1', role });
    const res = await request(app).post('/api/auth/login').send({ email, password: 'strong-pass-1' });
    return res.body.token as string;
  }

  it('GET /api/auth/me needs a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/auth/me returns the user for a valid token', async () => {
    const token = await tokenFor('FAN');
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'fan@example.com', role: 'FAN' });
  });

  it('rejects a tampered token', async () => {
    const token = await tokenFor('FAN');
    const [h, p, s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p!, 'base64url').toString()), role: 'ADMIN' })).toString('base64url');
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${h}.${forged}.${s}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const user = await createUser({ email: 'old@example.com', password: 'strong-pass-1' });
    const expired = jwt.sign({ role: 'FAN' }, process.env.JWT_SECRET!, { subject: user.id, issuer: 'krikbuzz', expiresIn: -1 });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a valid token whose user no longer exists', async () => {
    const token = await tokenFor('FAN');
    await prisma.user.deleteMany();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('admin-only route: no token 401, fan 403, admin 200', async () => {
    const anon = await request(app).get('/api/admin/ping');
    const fanRes = await request(app).get('/api/admin/ping').set('Authorization', `Bearer ${await tokenFor('FAN')}`);
    const adminRes = await request(app).get('/api/admin/ping').set('Authorization', `Bearer ${await tokenFor('ADMIN')}`);
    expect(anon.status).toBe(401);
    expect(fanRes.status).toBe(403);
    expect(fanRes.body.error.code).toBe('FORBIDDEN');
    expect(adminRes.status).toBe(200);
  });

  it('uses the role from the database, not from the token', async () => {
    const token = await tokenFor('ADMIN');
    await prisma.user.update({ where: { email: 'admin@example.com' }, data: { role: 'FAN' } });
    const res = await request(app).get('/api/admin/ping').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});
