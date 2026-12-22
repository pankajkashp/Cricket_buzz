import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchSocket, retryDelay } from '../src/lib/matchSocket';
import type { BallDTO } from '../src/lib/types';

/** A socket we control by hand. */
class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  static get last() {
    return FakeSocket.all.at(-1)!;
  }
  readyState = 1;
  sent: string[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  ball(...seqs: number[]) {
    for (const seq of seqs) this.onmessage?.({ data: JSON.stringify({ type: 'ball', seq }) });
  }
  message(type: string) {
    this.onmessage?.({ data: JSON.stringify({ type }) });
  }
}

const balls = (...seqs: number[]) => seqs.map((seq) => ({ seq })) as BallDTO[];

function setup(fetchBalls: (since: number) => Promise<BallDTO[]> = async () => []) {
  const seen: number[] = [];
  const status: string[] = [];
  const caughtUp: number[] = [];
  const other: string[] = [];
  const fetchSpy = vi.fn(fetchBalls);
  const socket = new MatchSocket({
    since: 10,
    url: (since) => `ws://test/ws?since=${since}`,
    fetchBalls: fetchSpy,
    onBall: (b) => seen.push(b.seq),
    onMessage: (m) => other.push(m.type),
    onStatus: (s) => status.push(s),
    onCaughtUp: (n) => caughtUp.push(n),
  });
  socket.connect();
  return { socket, seen, status, caughtUp, other, fetchSpy };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MatchSocket', () => {
  it('starts after the last known ball and applies balls in order', () => {
    const { seen, status } = setup();
    expect(FakeSocket.last.url).toContain('since=10');
    FakeSocket.last.ball(11, 12);
    FakeSocket.last.message('replay_complete');
    FakeSocket.last.ball(13);
    expect(seen).toEqual([11, 12, 13]);
    expect(status).toEqual(['connecting', 'live']);
  });

  it('ignores duplicates and old balls', () => {
    const { seen, fetchSpy } = setup();
    FakeSocket.last.ball(11, 11, 10, 3, 12, 11);
    expect(seen).toEqual([11, 12]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a gap is loaded over REST; balls that arrive meanwhile wait for their turn', async () => {
    let answer: (b: BallDTO[]) => void = () => undefined;
    const { seen, fetchSpy } = setup(() => new Promise((r) => (answer = r)));
    FakeSocket.last.ball(11, 14, 15); // 12 and 13 are missing
    expect(seen).toEqual([11]);
    expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(11);
    answer(balls(12, 13, 14)); // overlaps with the waiting 14
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.last.ball(16);
    expect(seen).toEqual([11, 12, 13, 14, 15, 16]);
  });

  it('accepts a jump when the server itself no longer has the old balls', async () => {
    const { seen } = setup(async () => balls(500, 501));
    FakeSocket.last.ball(500);
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.last.ball(502);
    expect(seen).toEqual([500, 501, 502]);
  });

  it('a gap that cannot be loaded leads to a reconnect from the last good ball', async () => {
    const { seen } = setup(async () => Promise.reject(new Error('down')));
    FakeSocket.last.ball(11, 13);
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.last.url).toContain('since=11');
    FakeSocket.last.ball(12, 13);
    expect(seen).toEqual([11, 12, 13]);
  });

  it('reconnects with the last seq and reports how many balls it caught up', async () => {
    const { seen, status, caughtUp } = setup();
    FakeSocket.last.ball(11);
    FakeSocket.last.message('replay_complete');
    FakeSocket.last.ball(12);
    FakeSocket.last.close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSocket.last.url).toContain('since=12');
    FakeSocket.last.ball(13, 14);
    FakeSocket.last.message('replay_complete');
    expect(seen).toEqual([11, 12, 13, 14]);
    expect(caughtUp).toEqual([2]);
    expect(status).toEqual(['connecting', 'live', 'reconnecting', 'reconnecting', 'live']);
  });

  it('late events of a replaced socket are ignored', async () => {
    const { seen } = setup();
    const old = FakeSocket.last;
    old.close();
    await vi.advanceTimersByTimeAsync(1000);
    old.ball(11);
    expect(seen).toEqual([]);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('pings, and reconnects when the line is silent', async () => {
    setup();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(FakeSocket.last.sent).toEqual(['{"type":"ping"}']);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(FakeSocket.all.length).toBeGreaterThan(1);
  });

  it('offline: no retries until the network is back; close: never again', async () => {
    const { socket, status } = setup();
    socket.goOffline();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(status.at(-1)).toBe('offline');
    socket.retryNow();
    expect(FakeSocket.all).toHaveLength(2);
    socket.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('other messages are passed on', () => {
    const { other } = setup();
    FakeSocket.last.message('commentary');
    FakeSocket.last.message('pong');
    expect(other).toEqual(['commentary']);
  });

  it('waits longer after every failure, up to 15 s', () => {
    expect([0, 1, 2, 10].map((n) => retryDelay(n, 1))).toEqual([500, 1000, 2000, 15_000]);
    expect(retryDelay(0, 0)).toBe(250);
  });
});
