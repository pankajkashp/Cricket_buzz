import { BALLS_PER_OVER, MAX_LEGAL_BALLS } from './engine';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 98 legal balls → "16.2" */
export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over = runs ÷ (legal balls ÷ 6), 2 decimals. 0 before the first legal ball. */
export function runRate(runs: number, legalBalls: number): number {
  return legalBalls === 0 ? 0 : round2((runs * BALLS_PER_OVER) / legalBalls);
}

/** Runs still needed in a chase, or null when there is no target. */
export function requiredRuns(target: number | null, runs: number): number | null {
  return target === null ? null : Math.max(0, target - runs);
}

export function requiredRunRate(target: number | null, runs: number, legalBalls: number): number | null {
  const need = requiredRuns(target, runs);
  const ballsLeft = MAX_LEGAL_BALLS - legalBalls;
  if (need === null) return null;
  if (ballsLeft <= 0) return null;
  return round2((need * BALLS_PER_OVER) / ballsLeft);
}

export function strikeRate(runs: number, balls: number): number {
  return balls === 0 ? 0 : round2((runs * 100) / balls);
}

export function economy(runs: number, legalBalls: number): number {
  return runRate(runs, legalBalls);
}

/** Short chip label for one delivery: "0", "4", "W", "1wd", "nb4", "2lb", "1b". */
export function ballLabel(b: { batRuns: number; extraType: string | null; extraRuns: number; isWicket: boolean }): string {
  if (b.isWicket) return 'W';
  switch (b.extraType) {
    case 'WIDE':
      return `${b.extraRuns}wd`;
    case 'NO_BALL':
      return `nb${b.batRuns || ''}`;
    case 'BYE':
      return `${b.extraRuns}b`;
    case 'LEG_BYE':
      return `${b.extraRuns}lb`;
    default:
      return String(b.batRuns);
  }
}
