import { create } from 'zustand';
import type { Connection } from '../lib/matchSocket';
import type { BallDTO, CommentaryLine, MatchState } from '../lib/types';
import { applyBall } from './applyBall';

const KEEP_BALLS = 300;
const KEY = 'kb-last-score';

type Saved = { state: MatchState; at: number };

type MatchStore = {
  state: MatchState | null;
  /** When the shown score was last confirmed by the server. */
  updatedAt: number | null;
  /** The latest balls, oldest first. */
  balls: BallDTO[];
  commentary: Record<number, string>;
  connection: Connection;
  /** Set for a few seconds after a reconnect. */
  caughtUp: number | null;
  reset: (matchId: string) => void;
  setSnapshot: (state: MatchState) => void;
  addBalls: (balls: BallDTO[]) => void;
  addCommentary: (lines: CommentaryLine[]) => void;
};

/** The last score of an earlier visit, so an offline fan sees something true instead of an empty page. */
function lastScore(matchId: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved?.state.matchId === matchId ? saved : null;
  } catch {
    return null;
  }
}

export function saveLastScore(): void {
  const { state, updatedAt } = useMatch.getState();
  if (state?.game && updatedAt) localStorage.setItem(KEY, JSON.stringify({ state, at: updatedAt } satisfies Saved));
}

export const useMatch = create<MatchStore>((set) => ({
  state: null,
  updatedAt: null,
  balls: [],
  commentary: {},
  connection: 'connecting',
  caughtUp: null,

  reset(matchId) {
    const saved = lastScore(matchId);
    set({ state: saved?.state ?? null, updatedAt: saved?.at ?? null, balls: [], commentary: {}, connection: 'connecting', caughtUp: null });
  },

  /** A snapshot can be older than the balls that arrived while it was on its way: apply those again on top. */
  setSnapshot(snapshot) {
    set(({ balls }) => ({ state: balls.reduce(applyBall, snapshot), updatedAt: Date.now() }));
  },

  addBalls(added) {
    set(({ state, balls }) => {
      const last = balls.at(-1)?.seq ?? 0;
      const fresh = added.filter((b) => b.seq > last);
      return { state: state && fresh.reduce(applyBall, state), updatedAt: Date.now(), balls: [...balls, ...fresh].slice(-KEEP_BALLS) };
    });
  },

  addCommentary(lines) {
    set(({ commentary, balls }) => {
      const oldest = balls[0]?.seq ?? 0;
      const kept = Object.entries(commentary).filter(([seq]) => Number(seq) >= oldest);
      return { commentary: Object.fromEntries([...kept, ...lines.map((l) => [String(l.seq), l.text] as const)]) };
    });
  },
}));
