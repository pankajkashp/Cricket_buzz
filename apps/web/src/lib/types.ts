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
