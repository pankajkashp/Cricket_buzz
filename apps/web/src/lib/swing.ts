import type { BallDTO, Game, Swing, SwingPoint, Team } from './types';

/** The two sides in the order they bat. The chance the server sends always belongs to the first one. */
export function sidesOf(game: Game): [first: Team, second: Team] {
  const first = game.teams.find((t) => t.id === game.battingFirstId)!;
  return [first, game.teams.find((t) => t.id !== first.id)!];
}

/** Whole percent for both sides, adding up to 100. Before the last ball nobody has 0 or 100. */
export function percents(firstSideWins: number): [first: number, second: number] {
  const first = Math.min(99, Math.max(1, Math.round(firstSideWins * 100)));
  return [first, 100 - first];
}

/** The line of this game: what the server sent, plus the balls that came in since. */
export function swingLine(swing: Swing | undefined, balls: BallDTO[], gameId: string): SwingPoint[] {
  const stored = swing?.gameId === gameId ? swing.points : [];
  const last = stored.at(-1)?.seq ?? 0;
  const live = balls
    .filter((b) => b.gameId === gameId && b.seq > last)
    .map((b) => ({ seq: b.seq, innings: b.innings, legalBalls: b.score.legalBalls, firstSideWins: b.firstSideWins }));
  return [...stored, ...live];
}

/** Where a ball sits on the time axis, 0 to 40 overs: the second innings starts at 20. */
export const overOf = (p: { innings: number; legalBalls: number }) => (p.innings - 1) * 20 + p.legalBalls / 6;
