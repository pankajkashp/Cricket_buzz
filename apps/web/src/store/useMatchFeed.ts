import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { MatchSocket } from '../lib/matchSocket';
import { resultText } from '../lib/picks';
import { handleSocketMessage, keys } from '../lib/queries';
import type { BallDTO, CommentaryLine, MatchState, Prediction } from '../lib/types';
import { needsResync } from './applyBall';
import { saveLastScore, useMatch } from './match';
import { showToast } from './toast';

const FIRST_BALLS = 130; // about one innings
const CAUGHT_UP_MS = 5000;

const fetchBalls = (matchId: string, since: number) => api<{ balls: BallDTO[] }>(`/matches/${matchId}/balls?since=${since}`).then((r) => r.balls);

/**
 * Keeps the store in step with one match while the page is open:
 * 1. load the scorecard and the latest balls  2. open the socket from exactly that point  3. apply what arrives.
 */
export function useMatchFeed(matchId: string): { error: ApiError | null; retry: () => void } {
  const token = useAuth((s) => s.session?.token);
  const queries = useQueryClient();
  const [error, setError] = useState<ApiError | null>(null);
  const [round, setRound] = useState(0); // +1 = start again

  useEffect(() => {
    const store = useMatch.getState();
    const set = useMatch.setState;
    let socket: MatchSocket | null = null;
    let stopped = false;
    let resyncTimer: ReturnType<typeof setTimeout> | undefined;
    let caughtUpTimer: ReturnType<typeof setTimeout> | undefined;

    const loadState = async () => {
      const state = await api<MatchState>(`/matches/${matchId}/state`);
      if (!stopped) store.setSnapshot(state);
      return state;
    };
    /** Waits a random moment first: all fans see the over end together, and must not all ask together. */
    const resync = () => {
      clearTimeout(resyncTimer);
      resyncTimer = setTimeout(
        () =>
          void loadState()
            .then(saveLastScore)
            .catch(() => undefined),
        100 + Math.random() * 500,
      );
    };

    /** The socket replays balls but not commentary, so every time we go live we load the lines of the balls we show. */
    const loadCommentary = async () => {
      const since = (useMatch.getState().balls[0]?.seq ?? 1) - 1;
      const { commentary } = await api<{ commentary: CommentaryLine[] }>(`/matches/${matchId}/commentary?since=${since}`);
      if (!stopped) store.addCommentary(commentary);
    };

    async function start() {
      store.reset(matchId);
      setError(null);
      const { lastSeq } = await loadState();
      saveLastScore();
      const since = Math.max(0, lastSeq - FIRST_BALLS);
      const balls = await fetchBalls(matchId, since);
      if (stopped) return;
      store.addBalls(balls);

      socket = new MatchSocket({
        since: balls.at(-1)?.seq ?? lastSeq,
        url(from) {
          const query = new URLSearchParams({ matchId, since: String(from), ...(token && { token }) });
          return `${location.origin.replace('http', 'ws')}/ws?${query}`;
        },
        fetchBalls: (from) => fetchBalls(matchId, from),
        onBall(ball) {
          const before = useMatch.getState().state;
          store.addBalls([ball]);
          saveLastScore(); // after every ball: the connection can go at any moment
          if (before && needsResync(before, ball)) resync();
          if (ball.events.overEnd || ball.events.inningsEnd) {
            void queries.invalidateQueries({ queryKey: keys.overs(matchId) });
            // The line grows by itself; only the turning points need the server, and they can wait a random moment.
            setTimeout(() => void queries.invalidateQueries({ queryKey: keys.swing(matchId) }), Math.random() * 3000);
          }
        },
        onMessage(msg) {
          if (msg.type === 'commentary') store.addCommentary([msg as unknown as CommentaryLine]);
          handleSocketMessage(queries, matchId, msg);
          if (msg.type === 'prediction_scored') {
            const p = msg as unknown as Prediction;
            showToast(
              p.status === 'VOID' ? `Over ${p.over + 1} never happened. Your pick is void.` : `Over ${p.over + 1}: ${resultText(p)}. +${p.points}`,
            );
          }
        },
        onStatus(connection) {
          set({ connection });
          if (connection === 'live') void loadCommentary().catch(() => undefined);
        },
        onCaughtUp(caughtUp) {
          set({ caughtUp });
          clearTimeout(caughtUpTimer);
          caughtUpTimer = setTimeout(() => set({ caughtUp: null }), CAUGHT_UP_MS);
          resync();
          // Chat, results and ranks that were sent while we were away.
          for (const key of [keys.chat, keys.predictions, keys.leaderboard, keys.overs, keys.summaries, keys.swing])
            void queries.invalidateQueries({ queryKey: key(matchId) });
        },
      });
      socket.connect();
    }

    start().catch((err: ApiError) => {
      if (stopped) return;
      setError(err);
      set({ connection: 'offline' });
    });

    const online = () => (socket ? socket.retryNow() : setRound((n) => n + 1));
    const offline = () => (socket ? socket.goOffline() : set({ connection: 'offline' }));
    const visible = () => document.visibilityState === 'visible' && navigator.onLine && socket?.retryNow();
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      socket?.close();
      clearTimeout(resyncTimer);
      clearTimeout(caughtUpTimer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [matchId, token, round, queries]);

  return { error, retry: () => setRound((n) => n + 1) };
}
