import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api, type ApiError } from './api';
import { useAuth } from './auth';
import type { ChatMessage, FeedMessage, Leaderboard, OverTotal, Prediction, InningsSummary, Swing } from './types';

/** What we ask the server for, and how socket messages update those answers without asking again. */

const KEEP_MESSAGES = 200;

/** The user id is part of a key when the answer depends on who asks. */
export const keys = {
  leaderboard: (matchId: string, userId?: string) => ['leaderboard', matchId, ...(userId ? [userId] : [])],
  predictions: (matchId: string, userId?: string) => ['predictions', matchId, ...(userId ? [userId] : [])],
  chat: (matchId: string) => ['chat', matchId],
  overs: (matchId: string) => ['overs', matchId],
  summaries: (matchId: string) => ['summaries', matchId],
  swing: (matchId: string) => ['swing', matchId],
};

export function useLeaderboard(matchId: string) {
  const userId = useAuth((s) => s.session?.user.id);
  return useQuery<Leaderboard, ApiError>({
    queryKey: keys.leaderboard(matchId, userId ?? 'guest'),
    queryFn: () => api(`/matches/${matchId}/leaderboard`),
  });
}

export function usePredictions(matchId: string) {
  const userId = useAuth((s) => s.session?.user.id);
  return useQuery<Prediction[], ApiError>({
    queryKey: keys.predictions(matchId, userId),
    queryFn: () => api<{ predictions: Prediction[] }>(`/matches/${matchId}/predictions/me?scope=all`).then((r) => r.predictions),
    enabled: Boolean(userId),
  });
}

/** Oldest first, as a chat is read. */
export function useChat(matchId: string) {
  return useQuery<ChatMessage[], ApiError>({
    queryKey: keys.chat(matchId),
    queryFn: () => api<{ messages: ChatMessage[] }>(`/matches/${matchId}/chat`).then((r) => r.messages.reverse()),
  });
}

export function useOvers(matchId: string) {
  return useQuery<OverTotal[], ApiError>({
    queryKey: keys.overs(matchId),
    queryFn: () => api<{ overs: OverTotal[] }>(`/matches/${matchId}/overs`).then((r) => r.overs),
  });
}

export function useSwing(matchId: string) {
  return useQuery<Swing, ApiError>({ queryKey: keys.swing(matchId), queryFn: () => api(`/matches/${matchId}/swing`) });
}

export function useSummaries(matchId: string) {
  return useQuery<InningsSummary[], ApiError>({
    queryKey: keys.summaries(matchId),
    queryFn: () => api<{ summaries: InningsSummary[] }>(`/matches/${matchId}/summaries`).then((r) => r.summaries),
  });
}

/** Our own message arrives twice, as the answer to our request and over the socket: the id keeps it single. */
export function addChatMessage(queries: QueryClient, matchId: string, message: ChatMessage): void {
  queries.setQueryData<ChatMessage[]>(keys.chat(matchId), (old) =>
    old && !old.some((m) => m.id === message.id) ? [...old, message].slice(-KEEP_MESSAGES) : old,
  );
}

export function handleSocketMessage(queries: QueryClient, matchId: string, msg: FeedMessage): void {
  if (msg.type === 'chat') addChatMessage(queries, matchId, msg.message as ChatMessage);
  if (msg.type === 'leaderboard') {
    const top = msg.top as Leaderboard['leaderboard'];
    queries.setQueriesData<Leaderboard>({ queryKey: keys.leaderboard(matchId) }, (old) => {
      const me = old?.me && (top.find((r) => r.userId === old.me!.userId) ?? old.me);
      return old && { leaderboard: top, ...(old.me !== undefined && { me: me ?? null }) };
    });
  }
  if (msg.type === 'innings_summary') void queries.invalidateQueries({ queryKey: keys.summaries(matchId) });
  if (msg.type === 'prediction_scored') {
    // All results of an over arrive together. A random second keeps the fans from asking together too.
    setTimeout(() => {
      void queries.invalidateQueries({ queryKey: keys.predictions(matchId) });
      void queries.invalidateQueries({ queryKey: keys.leaderboard(matchId) });
    }, Math.random() * 1000);
  }
}
