import { QueryClient } from '@tanstack/react-query';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Bucket, ChatMessage, Leaderboard, Prediction, Rank } from '../src/lib/types';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
let q: typeof import('../src/lib/queries');
beforeAll(async () => {
  q = await import('../src/lib/queries');
});

const message = (id: string) => ({ id, text: id, createdAt: '', user: { id: 'u', name: 'U' } }) as ChatMessage;
const rank = (userId: string, n: number, points: number) =>
  ({ userId, rank: n, points, name: userId, predictions: 1, exact: 0, accuracy: 0 }) as Rank;

describe('socket messages update the cached answers', () => {
  it('a chat message is added once, also when it comes from two sides', () => {
    const queries = new QueryClient();
    queries.setQueryData(q.keys.chat('demo'), [message('a')]);
    q.handleSocketMessage(queries, 'demo', { type: 'chat', message: message('b') });
    q.addChatMessage(queries, 'demo', message('b'));
    expect(queries.getQueryData<ChatMessage[]>(q.keys.chat('demo'))!.map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('a new leaderboard keeps "me", with the new rank when I am in the top 10', () => {
    const queries = new QueryClient();
    const mine = q.keys.leaderboard('demo', 'me');
    queries.setQueryData<Leaderboard>(mine, { leaderboard: [], me: rank('me', 14, 3) });
    queries.setQueryData<Leaderboard>(q.keys.leaderboard('demo', 'guest'), { leaderboard: [] });
    q.handleSocketMessage(queries, 'demo', { type: 'leaderboard', top: [rank('x', 1, 20)] });
    expect(queries.getQueryData<Leaderboard>(mine)).toEqual({ leaderboard: [rank('x', 1, 20)], me: rank('me', 14, 3) });
    q.handleSocketMessage(queries, 'demo', { type: 'leaderboard', top: [rank('me', 1, 23)] });
    expect(queries.getQueryData<Leaderboard>(mine)!.me).toEqual(rank('me', 1, 23));
    expect(queries.getQueryData<Leaderboard>(q.keys.leaderboard('demo', 'guest'))).toEqual({ leaderboard: [rank('me', 1, 23)] });
  });
});

describe('picks', () => {
  const pick = (status: Prediction['status'], points = 0) => ({ status, points, bucket: '0-5' as Bucket, actualRuns: 4 }) as Prediction;
  it('streak counts scoring picks from the newest; waiting and void picks do not break it', async () => {
    const { streak } = await import('../src/lib/picks');
    expect(streak([])).toBe(0);
    expect(streak([pick('PENDING'), pick('SCORED', 10), pick('VOID'), pick('SCORED', 3), pick('SCORED', 0), pick('SCORED', 10)])).toBe(2);
    expect(streak([pick('SCORED', 0), pick('SCORED', 10)])).toBe(0);
  });
});
