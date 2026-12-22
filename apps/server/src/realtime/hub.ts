import WebSocket from 'ws';
import type { BallDTO } from '../cricket/ballDto';
import { logger } from '../lib/logger';
import { loadBalls } from '../modules/matches/balls';
import type { Bus, BusMessage } from './bus';

const REPLAY_PAGE = 500;
const MAX_BUFFERED_BALLS = 1000;
const MAX_BUFFERED_BYTES = 1024 * 1024;
const HEARTBEAT_MS = 15_000;
const MAX_CLIENT_MSGS_PER_SECOND = 20;

type Client = {
  ws: WebSocket;
  matchId: string;
  userId: string | null;
  mode: 'replaying' | 'live';
  /** Live balls that arrived while this client was replaying. */
  buffer: { seq: number; data: string }[];
  /** The highest seq sent on this socket. Nothing with seq <= lastSent is ever sent again. */
  lastSent: number;
  alive: boolean;
  msgWindowStart: number;
  msgCount: number;
};

type Room = { clients: Set<Client>; unsubscribe: () => void };

/** Holds every open socket of this instance and delivers bus messages to them. */
export class Hub {
  private readonly rooms = new Map<string, Room>();
  private readonly heartbeat: NodeJS.Timeout;
  private messagesSent = 0;
  private slowClientDrops = 0;
  private lastBroadcastMs = 0;

  constructor(
    private readonly bus: Bus,
    heartbeatMs = HEARTBEAT_MS,
  ) {
    this.heartbeat = setInterval(() => this.checkHeartbeats(), heartbeatMs);
    this.heartbeat.unref();
  }

  get clientCount(): number {
    let total = 0;
    for (const room of this.rooms.values()) total += room.clients.size;
    return total;
  }

  metrics() {
    return {
      connections: Object.fromEntries([...this.rooms].map(([id, room]) => [id, room.clients.size])),
      messagesSent: this.messagesSent,
      slowClientDrops: this.slowClientDrops,
      lastBroadcastMs: this.lastBroadcastMs,
    };
  }

  /** Subscribe first (join the room), then replay: no ball can fall between the two. */
  addClient(ws: WebSocket, opts: { matchId: string; since: number; userId: string | null }): void {
    const client: Client = {
      ws,
      matchId: opts.matchId,
      userId: opts.userId,
      mode: 'replaying',
      buffer: [],
      lastSent: opts.since,
      alive: true,
      msgWindowStart: 0,
      msgCount: 0,
    };
    this.join(client);

    const leaveUser = client.userId
      ? this.bus.subscribe(`user:${client.userId}`, (msg) => this.send(client, JSON.stringify(msg)))
      : undefined;
    ws.on('close', () => {
      this.leave(client);
      leaveUser?.();
    });
    // e.g. a frame over maxPayload: ws closes the socket itself, we only must not crash.
    ws.on('error', (err) => logger.debug({ err: err.message }, 'ws client error'));
    ws.on('pong', () => {
      client.alive = true;
    });
    ws.on('message', (raw) => this.onClientMessage(client, raw.toString()));

    void this.replay(client);
  }

  /** Closes every socket (clients reconnect with their last seq) and stops the heartbeat. */
  close(): void {
    clearInterval(this.heartbeat);
    for (const room of this.rooms.values()) {
      room.unsubscribe();
      for (const { ws } of room.clients) {
        ws.close(1001, 'server restarting');
        setTimeout(() => ws.terminate(), 1000).unref(); // for a client that never answers the close
      }
    }
    this.rooms.clear();
  }

  private join(client: Client): void {
    let room = this.rooms.get(client.matchId);
    if (!room) {
      const clients = new Set<Client>();
      const unsubscribe = this.bus.subscribe(`match:${client.matchId}`, (msg) => this.broadcast(clients, msg));
      room = { clients, unsubscribe };
      this.rooms.set(client.matchId, room);
    }
    room.clients.add(client);
  }

  private leave(client: Client): void {
    const room = this.rooms.get(client.matchId);
    if (!room) return;
    room.clients.delete(client);
    if (room.clients.size === 0) {
      room.unsubscribe();
      this.rooms.delete(client.matchId);
    }
  }

  /** Serialises once, then sends the same string to every socket in the room. */
  private broadcast(clients: Set<Client>, msg: BusMessage): void {
    const started = performance.now();
    const data = JSON.stringify(msg);
    for (const client of clients) {
      if (msg.type === 'ball') this.onBall(client, (msg as unknown as BallDTO).seq, data);
      else this.send(client, data);
    }
    this.lastBroadcastMs = Math.round((performance.now() - started) * 100) / 100;
  }

  /** Sends the stored balls that nobody published to this instance (another process bowled them). */
  async catchUp(matchId: string): Promise<void> {
    const live = [...(this.rooms.get(matchId)?.clients ?? [])].filter((c) => c.mode === 'live');
    if (live.length === 0) return;
    const { balls } = await loadBalls(matchId, Math.min(...live.map((c) => c.lastSent)), REPLAY_PAGE);
    for (const ball of balls) {
      const data = JSON.stringify(ball);
      for (const client of live) this.onBall(client, ball.seq, data);
    }
  }

  private onBall(client: Client, seq: number, data: string): void {
    if (client.mode === 'replaying') {
      client.buffer.push({ seq, data });
      // Safe to forget old ones: the ball is already in the DB, and replay() re-reads any gap.
      if (client.buffer.length > MAX_BUFFERED_BALLS) client.buffer.shift();
      return;
    }
    if (seq <= client.lastSent) return; // duplicate
    if (seq > client.lastSent + 1) {
      // A ball never reached this instance (e.g. a Redis hiccup): fetch the gap from the DB.
      client.mode = 'replaying';
      client.buffer.push({ seq, data });
      void this.replay(client);
      return;
    }
    this.sendBall(client, seq, data);
  }

  /**
   * Sends all stored balls after lastSent, then the balls buffered meanwhile, then goes live.
   * The flush has no `await` in it, so no new ball can slip in between "flush" and "live".
   */
  private async replay(client: Client): Promise<void> {
    let reread = false;
    try {
      while (client.ws.readyState === WebSocket.OPEN) {
        const { balls, hasMore } = await loadBalls(client.matchId, client.lastSent, REPLAY_PAGE);
        for (const ball of balls) this.sendBall(client, ball.seq, JSON.stringify(ball));
        if (hasMore) {
          await this.drained(client); // go only as fast as this client can read
          continue;
        }

        const pending = client.buffer.filter((b) => b.seq > client.lastSent).sort((a, b) => a.seq - b.seq);
        const gap = pending.some((b, i) => b.seq !== client.lastSent + 1 + i);
        // A live ball is published after its commit, so the balls before it are in the DB by now: read again.
        // An empty answer may be older than that ball. If a second read is empty too, the ball does not exist.
        if (gap && (balls.length > 0 || !reread)) {
          reread = balls.length === 0;
          continue;
        }

        for (const b of pending) this.sendBall(client, b.seq, b.data);
        client.buffer = [];
        client.mode = 'live';
        this.send(client, JSON.stringify({ type: 'replay_complete', lastSeq: client.lastSent }));
        return;
      }
    } catch (err) {
      logger.error({ err, matchId: client.matchId }, 'replay failed');
      client.ws.close(1011, 'replay failed'); // the client reconnects with its last seq
    }
  }

  private sendBall(client: Client, seq: number, data: string): void {
    if (seq <= client.lastSent) return;
    client.lastSent = seq;
    this.send(client, data);
  }

  private send(client: Client, data: string): void {
    const { ws } = client;
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      // Too slow to keep up: drop it before it eats our memory. It reconnects and replays.
      this.slowClientDrops += 1;
      logger.warn({ slowClientDrops: this.slowClientDrops }, 'dropped a slow ws client');
      ws.terminate();
      return;
    }
    ws.send(data);
    this.messagesSent += 1;
  }

  /** Resolves when everything sent so far has left this process (or the socket is gone). */
  private drained(client: Client): Promise<void> {
    return new Promise((resolve) => client.ws.ping(undefined, undefined, () => resolve()));
  }

  /** The only command a client has is {"type":"ping"}. Anything else is ignored; flooding closes the socket. */
  private onClientMessage(client: Client, raw: string): void {
    const now = Date.now();
    if (now - client.msgWindowStart >= 1000) {
      client.msgWindowStart = now;
      client.msgCount = 0;
    }
    client.msgCount += 1;
    if (client.msgCount > MAX_CLIENT_MSGS_PER_SECOND) {
      client.ws.close(1008, 'too many messages');
      return;
    }
    try {
      const msg: unknown = JSON.parse(raw);
      if (typeof msg === 'object' && msg !== null && 'type' in msg && msg.type === 'ping') {
        this.send(client, '{"type":"pong"}');
      }
    } catch {
      // not JSON: ignore
    }
  }

  /** A socket that did not answer the previous ping is dead (phone lost signal): remove it. */
  private checkHeartbeats(): void {
    for (const room of this.rooms.values()) {
      for (const client of room.clients) {
        if (!client.alive) {
          client.ws.terminate();
          continue;
        }
        client.alive = false;
        client.ws.ping();
      }
    }
  }
}
