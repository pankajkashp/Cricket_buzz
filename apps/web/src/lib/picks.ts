import type { Bucket, Prediction } from './types';

export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
export const showBucket = (b: Bucket) => b.replace('-', '–');

/** How many of the latest settled picks in a row scored points. Overs that never happened do not count. */
export function streak(newestFirst: Prediction[]): number {
  const scored = newestFirst.filter((p) => p.status === 'SCORED');
  const miss = scored.findIndex((p) => p.points === 0);
  return miss === -1 ? scored.length : miss;
}

export function resultText(p: Prediction): string {
  if (p.status === 'PENDING') return 'Waiting for the over';
  if (p.status === 'VOID') return 'The over never happened';
  const runs = p.actualRuns === 1 ? '1 run' : `${p.actualRuns} runs`;
  return p.points === 10 ? `${runs}, exact` : p.points > 0 ? `${runs}, close` : `${runs}, missed`;
}
