import { describe, expect, it } from 'vitest';
import { sharedAnswer } from '../../src/lib/sharedAnswer';

describe('sharedAnswer', () => {
  it('reads once for many requests, and again when the version changes', async () => {
    let ball = 1;
    let reads = 0;
    const answer = sharedAnswer(async () => String(ball), async (id) => ({ id, ball, reads: (reads += 1) }));
    const all = await Promise.all(Array.from({ length: 100 }, () => answer('demo')));
    expect(new Set(all)).toEqual(new Set(['{"id":"demo","ball":1,"reads":1}']));
    expect(await answer('demo')).toBe(all[0]);
    ball = 2;
    expect(JSON.parse(await answer('demo'))).toEqual({ id: 'demo', ball: 2, reads: 2 });
  });

  it('keeps matches apart, and does not remember an error', async () => {
    let broken = true;
    const answer = sharedAnswer(async () => '1', async (id) => {
      if (broken) throw new Error('database down');
      return id;
    });
    await expect(answer('a')).rejects.toThrow('database down');
    broken = false;
    expect(await Promise.all([answer('a'), answer('b')])).toEqual(['"a"', '"b"']);
  });
});
