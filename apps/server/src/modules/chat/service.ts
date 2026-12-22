import type { LlmProvider } from '../../ai/provider';
import { notFound, tooMany, unprocessable } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import type { SlidingWindow } from '../../lib/slidingWindow';
import type { Bus } from '../../realtime/bus';
import { moderate } from './moderation';

export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;

export type ChatDeps = { bus: Bus; llm: LlmProvider; chatLimiter: SlidingWindow };

const select = { id: true, text: true, createdAt: true, user: { select: { id: true, name: true } } } as const;

async function assertMatch(matchId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
  if (!match) throw notFound(`Match ${matchId} not found`);
}

/**
 * Rate limit → moderate → store → broadcast. A refused message is neither stored nor sent to anyone.
 * The limit comes first, so blocked messages count too: nobody can flood us (and the AI quota) with abuse.
 */
export async function postMessage(deps: ChatDeps, userId: string, matchId: string, text: string) {
  await assertMatch(matchId);

  const { allowed, retryAfterMs } = await deps.chatLimiter.hit(`${matchId}:${userId}`);
  if (!allowed) throw tooMany('You are sending messages too fast', 'RATE_LIMITED', { retryAfterMs });

  const verdict = await moderate(deps.llm, text);
  if (!verdict.allowed) {
    throw unprocessable('This message breaks the chat rules', 'MESSAGE_BLOCKED', { category: verdict.category });
  }

  const message = await prisma.chatMessage.create({ data: { matchId, userId, text }, select });
  deps.bus.publish(`match:${matchId}`, { type: 'chat', message });
  return message;
}

/** Newest first. `before` = the id of the oldest message the client already has. */
export async function getHistory(matchId: string, before: string | undefined, limit: number) {
  await assertMatch(matchId);
  return prisma.chatMessage.findMany({
    where: { matchId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    ...(before && { cursor: { id: before }, skip: 1 }),
    select,
  });
}
