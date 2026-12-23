/**
 * Checks the API contract from docs/PROBLEM_STATEMENT.md on a running server, from the outside, as a grader would.
 *
 *   npm run test:contract -w apps/server                                    local server on port 4000
 *   TARGET_URL=https://… npm run test:contract -w apps/server -- -t reading   only what needs no account
 *
 * The second group creates two accounts and posts a few chat messages. With ADMIN_EMAIL and ADMIN_PASSWORD it also checks the admin step.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { until, TestClient } from '../helpers/wsClient';

const BASE = (process.env.TARGET_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const WS = `${BASE.replace('http', 'ws')}/ws`;

async function call(path: string, body?: unknown, token?: string) {
  const res = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  // The shape is what the tests check, so there is no type for it here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}
const lastSeq = async (): Promise<number> => (await call('/api/matches/demo/state')).body.lastSeq;

describe('reading, without an account', () => {
  it('health has exactly the agreed body', async () => {
    expect(await call('/api/health')).toEqual({ status: 200, body: { status: 'ok' } });
  });

  it('matches has the live demo match', async () => {
    const { status, body } = await call('/api/matches');
    expect(status).toBe(200);
    expect(body.matches).toContainEqual(expect.objectContaining({ id: 'demo' }));
  });

  it('balls returns every ball after since, ascending', async () => {
    const last = await lastSeq();
    const since = Math.max(0, last - 20); // a new database has only a few balls
    const { status, body } = await call(`/api/matches/demo/balls?since=${since}`);
    expect(status).toBe(200);
    expect(body.balls.length).toBeGreaterThanOrEqual(last - since);
    body.balls.forEach((ball: object, i: number) => expect(ball).toMatchObject({ type: 'ball', seq: since + 1 + i }));
    expect((await call('/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await call('/api/matches/no-such-match/balls?since=0')).status).toBe(404);
  });

  it('the socket replays what was missed, then sends live balls, without a gap', async () => {
    const since = Math.max(0, (await lastSeq()) - 10);
    const client = new TestClient(`${WS}?matchId=demo&since=${since}`);
    await until(() => client.has('replay_complete'));
    const replayed = client.seqs.length;
    await until(() => client.seqs.length >= replayed + 3, 15_000);
    expect(client.seqs).toEqual(client.seqs.map((_, i) => since + 1 + i));
    await client.close();
  });

  it('leaderboard is public', async () => {
    const { status, body } = await call('/api/matches/demo/leaderboard');
    expect(status).toBe(200);
    expect(Array.isArray(body.leaderboard)).toBe(true);
  });

  it('ask gives an answer as text', async () => {
    const { status, body } = await call('/api/matches/demo/ask', { question: 'What is the score?' });
    expect(status).toBe(200);
    expect(body.answer).toEqual(expect.any(String));
  });

  it.each(['predictions', 'chat', 'simulate'])('%s without a token is 401', async (action) => {
    expect((await call(`/api/matches/demo/${action}`, {})).status).toBe(401);
  });

  it('a wrong login is 401 and an empty signup is 400', async () => {
    expect((await call('/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password' })).status).toBe(401);
    expect((await call('/api/auth/signup', {})).status).toBe(400);
  });
});

describe('with accounts', () => {
  const password = randomUUID();
  const signUp = async (name: string) => {
    const email = `contract-${randomUUID()}@example.com`;
    const { status, body } = await call('/api/auth/signup', { email, password, name });
    expect([200, 201]).toContain(status);
    expect(body).toEqual({ token: expect.any(String), user: { id: expect.any(String), email, name, role: 'FAN' } });
    return { email, token: body.token as string };
  };

  it('sign up, log in and the same email twice', async () => {
    const { email } = await signUp('Contract One');
    const login = await call('/api/auth/login', { email, password });
    expect(login).toMatchObject({ status: 200, body: { token: expect.any(String), user: { email, role: 'FAN' } } });
    expect((await call('/api/auth/signup', { email, password, name: 'Again' })).status).toBe(409);
  });

  it('a fan predicts once per over, chats within the rules and cannot run the match', { timeout: 90_000 }, async () => {
    const { token } = await signUp('Contract Two');
    // Only the next over is open. In the last over of a game there is none (null): wait for the next game.
    // If the over starts between our two requests the answer is 409: take the one after it.
    let pick: object | null = null;
    const predict = (bucket: string) => call('/api/matches/demo/predictions', { ...pick, bucket }, token);
    let first = 409;
    while (first === 409) {
      pick = (await call('/api/matches/demo/state')).body.game.predictionWindow;
      if (pick) first = (await predict('6-10')).status;
      else await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    expect([200, 201]).toContain(first);
    expect((await predict('7-9')).status).toBe(400);
    expect((await predict('0-5')).status).toBe(409);

    const chat = (text: string) => call('/api/matches/demo/chat', { text }, token);
    expect([200, 201]).toContain((await chat('What a match, great batting today')).status);
    expect((await chat('you are a stupid idiot')).status).toBe(422);
    const lines = [
      'Good over from the bowler',
      'That was a lovely shot',
      'Come on, one more wicket',
      'Close game this one',
      'Run rate is climbing',
      'Nice running',
    ];
    const statuses: number[] = [];
    for (const line of lines) statuses.push((await chat(line)).status);
    expect(statuses).toContain(429);

    expect((await call('/api/matches/demo/simulate', {}, token)).status).toBe(403);
  });

  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  it.skipIf(!ADMIN_EMAIL || !ADMIN_PASSWORD)('the admin can bowl a ball', async () => {
    const login = await call('/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect(login.body.user.role).toBe('ADMIN');
    expect((await call('/api/matches/demo/simulate', {}, login.body.token)).status).toBe(200);
  });
});
