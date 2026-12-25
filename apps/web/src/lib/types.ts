/** Types come straight from the server code (types only, nothing is bundled), so the two can never disagree. */
import type { BallDTO } from '../../../server/src/cricket/ballDto';
import type { scorecardView } from '../../../server/src/modules/matches/scorecardView';

export type { BallDTO };
export type User = { id: string; email: string; name: string; role: 'FAN' | 'ADMIN' };
export type Team = { id: string; name: string; shortName: string; colour: string };
export type Scorecard = ReturnType<typeof scorecardView>;
export type Innings = Scorecard['innings'][number];
export type OverBall = { seq: number; label: string; isWicket: boolean; extraType: string | null; totalRuns: number };
export type ThisOver = { innings: number; over: number; runs: number; balls: OverBall[] };
export type Game = Scorecard & { id: string; number: number; teams: Team[]; thisOver: ThisOver | null };
/** The answer of GET /api/matches/:id/state */
export type MatchState = { matchId: string; status: 'LIVE' | 'PAUSED'; lastSeq: number; game: Game | null };
export type CommentaryLine = { seq: number; text: string };
/** Any message on the socket that is not a ball. */
export type FeedMessage = { type: string } & Record<string, unknown>;
export type Bucket = '0-5' | '6-10' | '11+';
export type Prediction = {
  id: string;
  gameId: string;
  gameNumber: number;
  innings: number;
  over: number;
  bucket: Bucket;
  status: 'PENDING' | 'SCORED' | 'VOID';
  actualRuns: number | null;
  points: number;
};
export type Rank = { rank: number; userId: string; name: string; points: number; predictions: number; exact: number; accuracy: number };
export type Leaderboard = { leaderboard: Rank[]; me?: Rank | null };
export type ChatMessage = { id: string; text: string; createdAt: string; user: { id: string; name: string } };
export type OverTotal = { innings: number; over: number; runs: number; wickets: number; boundary: boolean };
/** The answer of GET /api/matches/:id/swing. `change` > 0 helped the side that batted first. */
export type SwingPoint = { seq: number; innings: number; legalBalls: number; firstSideWins: number };
export type Moment = { seq: number; change: number; innings: number; over: string; text: string };
export type Swing = { gameId: string | null; points: SwingPoint[]; moments: Moment[] };
export type Answer = { answer: string; intent: string; evidence: { seq: number; over: string; text: string }[] };

/** What the AI (or our template) wrote about a finished innings. Every highlight comes with the balls that prove it. */
export type InningsSummary = {
  gameId: string;
  innings: number;
  team: { id: string; name: string; colour: string };
  score: string;
  summary: string;
  highlights: { text: string; evidence: { seq: number; over: string; text: string }[] }[];
};
