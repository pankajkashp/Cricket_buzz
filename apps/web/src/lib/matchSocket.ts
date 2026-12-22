import type { BallDTO, FeedMessage } from './types';

export type Connection = 'connecting' | 'live' | 'reconnecting' | 'offline';

export type MatchSocketOptions = {
  /** Builds the address for "everything after this seq". */
  url: (since: number) => string;
  /** The last ball the page already shows. */
  since: number;
  fetchBalls: (since: number) => Promise<BallDTO[]>;
  onBall: (ball: BallDTO) => void;
  onMessage: (msg: FeedMessage) => void;
  onStatus: (status: Connection) => void;
  /** After a reconnect: how many balls were missed and are now shown. */
  onCaughtUp: (count: number) => void;
};

const PING_MS = 20_000;
const SILENCE_MS = 45_000; // no message for this long, not even a pong: the line is dead
const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 15_000;

/** 0.5 s, 1 s, 2 s ... 15 s, each made 50 to 100 % as long, so fans do not all come back in the same moment. */
export function retryDelay(attempt: number, random = Math.random()): number {
  return Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** attempt) * (0.5 + random / 2);
}

/**
 * The client half of "no ball missed, none shown twice".
 * One rule decides everything: a ball is applied only when its seq is lastSeq + 1.
 *   seq <= lastSeq      we have it already: ignore
 *   seq == lastSeq + 1  apply
 *   seq >  lastSeq + 1  something is missing: keep the ball, load the gap over REST, then continue
 */
export class MatchSocket {
  private ws: WebSocket | null = null;
  private lastSeq: number;
  private waiting: BallDTO[] = [];
  private filling = false;
  private attempt = 0;
  private caughtUp = 0;
  private hasConnected = false;
  private replaying = true;
  private closed = false;
  private lastHeard = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly options: MatchSocketOptions) {
    this.lastSeq = options.since;
  }

  connect(): void {
    if (this.closed) return;
    clearTimeout(this.retryTimer);
    this.options.onStatus(this.hasConnected ? 'reconnecting' : 'connecting');
    this.replaying = true;
    this.caughtUp = 0;
    this.lastHeard = Date.now();

    const ws = new WebSocket(this.options.url(this.lastSeq)); // the server replays from here
    this.ws = ws;
    ws.onmessage = (event) => {
      if (this.ws === ws) this.receive(String(event.data));
    };
    ws.onclose = () => {
      if (this.ws === ws) this.lost();
    };
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastHeard > SILENCE_MS) this.lost();
      else if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
    }, PING_MS);
  }

  /** The browser says the network is gone: do not waste battery on retries. */
  goOffline(): void {
    this.drop();
    this.options.onStatus('offline');
  }

  /** The network is back, or the fan returned to the tab: try now instead of waiting for the timer. */
  retryNow(): void {
    if (this.ws?.readyState === WebSocket.OPEN && Date.now() - this.lastHeard < PING_MS) return;
    this.drop();
    this.attempt = 0;
    this.connect();
  }

  close(): void {
    this.closed = true;
    this.drop();
  }

  private drop(): void {
    clearTimeout(this.retryTimer);
    clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null; // its late events are ignored from now on
    ws?.close();
  }

  private lost(): void {
    this.drop();
    if (this.closed) return;
    this.options.onStatus('reconnecting');
    this.retryTimer = setTimeout(() => this.connect(), retryDelay(this.attempt));
    this.attempt += 1;
  }

  private receive(raw: string): void {
    this.lastHeard = Date.now();
    const msg = JSON.parse(raw) as FeedMessage;
    if (msg.type === 'ball') this.offer(msg as unknown as BallDTO);
    else if (msg.type === 'replay_complete') this.nowLive();
    else if (msg.type !== 'pong') this.options.onMessage(msg);
  }

  private nowLive(): void {
    if (this.hasConnected) this.options.onCaughtUp(this.caughtUp);
    this.hasConnected = true;
    this.replaying = false;
    this.attempt = 0;
    this.options.onStatus('live');
  }

  private offer(ball: BallDTO): void {
    if (this.filling) {
      this.waiting.push(ball); // order matters: first the gap, then this one
    } else if (ball.seq === this.lastSeq + 1) {
      this.apply(ball);
    } else if (ball.seq > this.lastSeq) {
      this.waiting.push(ball);
      void this.fillGap();
    }
  }

  private apply(ball: BallDTO): void {
    this.lastSeq = ball.seq;
    if (this.replaying) this.caughtUp += 1;
    this.options.onBall(ball);
  }

  /**
   * The answer of the REST API is the truth. If it also starts later than lastSeq + 1, the balls in between
   * no longer exist (the server deletes old games), so we accept the jump instead of asking forever.
   */
  private async fillGap(): Promise<void> {
    this.filling = true;
    try {
      const missing = await this.options.fetchBalls(this.lastSeq);
      for (const ball of [...missing, ...this.waiting]) if (ball.seq > this.lastSeq) this.apply(ball);
    } catch {
      this.lost(); // reconnecting replays from lastSeq, which repairs the gap too
    } finally {
      this.waiting = [];
      this.filling = false;
    }
  }
}
