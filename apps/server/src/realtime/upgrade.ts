import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { config } from '../config';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { verifyToken } from '../modules/auth/token';
import { MatchId, Seq } from '../modules/matches/schemas';
import type { Hub } from './hub';

const MAX_PAYLOAD_BYTES = 4096; // clients only ever send {"type":"ping"}
const MAX_CLIENTS = 5000; // protects the memory of a small free-tier instance

/** Our own share of the sockets per address. High on purpose: a college or an office can sit behind one address. */
const MAX_PER_IP = 300;

const WsQuery = z.object({ matchId: MatchId, since: Seq.optional(), token: z.string().max(2048).optional() });

/** Answers the upgrade request with a plain HTTP error and closes the connection. */
function reject(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/**
 * CORS does not apply to WebSockets, so we check Origin ourselves: another website must not be able
 * to open a socket from a fan's browser. Allowed: our own host and CORS_ORIGINS.
 * No Origin = not a browser (graders' scripts, curl): allowed, because the feed is public and
 * such a client could fake the header anyway.
 */
export function originAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  if (config.CORS_ORIGINS.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The client's address, counted like Express does with `trust proxy = 3`: 3 proxies from the right (see app.ts). */
export function clientIp(forwardedFor: string | undefined, remote: string | undefined): string {
  const chain = [...(forwardedFor?.split(',').map((ip) => ip.trim()) ?? []), remote ?? ''];
  return chain.at(-4) ?? chain[0]!;
}

/** Reading is public, so a bad or expired token only means "no personal events", never "no live score". */
function userIdFrom(token: string | undefined): string | null {
  if (!token) return null;
  try {
    return verifyToken(token).sub;
  } catch {
    return null;
  }
}

/** Handles `GET /ws?matchId=<id>&since=<seq>&token=<jwt?>` upgrades on the shared HTTP server. */
export function attachWebSocket(server: Server, hub: Hub, maxPerIp = MAX_PER_IP): void {
  const perIp = new Map<string, number>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES, perMessageDeflate: false });

  async function onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') return reject(socket, '404 Not Found');
    if (!originAllowed(req.headers.origin, req.headers.host)) return reject(socket, '403 Forbidden');
    if (hub.clientCount >= MAX_CLIENTS) return reject(socket, '503 Service Unavailable');

    const query = WsQuery.safeParse(Object.fromEntries(url.searchParams));
    if (!query.success) return reject(socket, '400 Bad Request');
    const { matchId, since, token } = query.data;
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { lastSeq: true } });
    if (!match) return reject(socket, '400 Bad Request');

    const ip = clientIp(req.headers['x-forwarded-for']?.toString(), req.socket.remoteAddress);
    if ((perIp.get(ip) ?? 0) >= maxPerIp) return reject(socket, '429 Too Many Requests');

    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      ws.on('close', () => {
        const left = perIp.get(ip)! - 1;
        if (left > 0) perIp.set(ip, left);
        else perIp.delete(ip);
      });
      hub.addClient(ws, { matchId, since: since ?? match.lastSeq, userId: userIdFrom(token) });
    });
  }

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', (err) => logger.debug({ err: err.message }, 'upgrade socket error'));
    // Never log req.url here: it can contain the token.
    onUpgrade(req, socket, head).catch((err) => {
      logger.error({ err }, 'ws upgrade failed');
      reject(socket, '500 Internal Server Error');
    });
  });
}
