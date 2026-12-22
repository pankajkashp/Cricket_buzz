export type PlayerRef = { id: string; name: string; battingOrder: number; bowlingRating: number };
export type TeamRef = { id: string; name: string; shortName: string; players: PlayerRef[] };

export type ExtraType = 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';
export type WicketType = 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED';

export type BatterCard = {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string | null; // e.g. "b Nair", "run out"
};

export type BowlerCard = { legalBalls: number; runs: number; wickets: number; maidens: number };

export type FallOfWicket = { wicket: number; runs: number; legalBalls: number; playerId: string };

export type InningsState = {
  number: 1 | 2;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { wides: number; noBalls: number; byes: number; legByes: number };
  target: number | null; // innings 2 only
  /** Batters in the order they came in. */
  batters: Record<string, BatterCard>;
  battedOrder: string[];
  bowlers: Record<string, BowlerCard>;
  striker: string;
  nonStriker: string;
  /** Null between overs: the next delivery picks a new bowler. */
  bowler: string | null;
  lastOverBowler: string | null;
  /** Runs off the current over (extras included) and runs charged to the bowler in it (for maidens). */
  overRuns: number;
  overBowlerRuns: number;
  /** True once any delivery (legal or not) of the current over has been bowled. */
  overStarted: boolean;
  fallOfWickets: FallOfWicket[];
  partnership: { runs: number; balls: number };
  complete: boolean;
};

export type GameState = {
  version: 1;
  teams: [TeamRef, TeamRef];
  battingFirstId: string;
  innings: InningsState[]; // 1 entry during innings 1, 2 entries after
  rngState: number;
  /** The next delivery is a free hit (after a no-ball; carries over a wide). */
  freeHit: boolean;
  status: 'LIVE' | 'COMPLETED';
  result: string | null;
};

/** The result of one delivery, everything the DB row and the DTO need. */
export type Delivery = {
  innings: 1 | 2;
  over: number; // 0-based
  ballInOver: number; // legal balls in this over after this delivery (0..6)
  isLegal: boolean;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extra: { type: ExtraType; runs: number } | null;
  totalRuns: number;
  wicket: { type: WicketType; playerOutId: string; creditedToBowler: boolean } | null;
  freeHit: boolean; // this delivery was a free hit
  score: { runs: number; wickets: number; legalBalls: number };
  target: number | null;
  events: { overEnd: boolean; inningsEnd: boolean; gameEnd: boolean };
  result: string | null;
};
