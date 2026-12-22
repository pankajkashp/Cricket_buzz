import type { Bucket as DbBucket } from '@prisma/client';

/** In order: the index distance between two buckets decides the points. */
export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const EXACT_POINTS = 10;
const ADJACENT_POINTS = 3;

// Postgres enum values cannot look like "0-5", so the API strings are mapped here and nowhere else.
export const TO_DB: Record<Bucket, DbBucket> = { '0-5': 'B0_5', '6-10': 'B6_10', '11+': 'B11_PLUS' };
export const FROM_DB: Record<DbBucket, Bucket> = { B0_5: '0-5', B6_10: '6-10', B11_PLUS: '11+' };

export function bucketOf(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (distance === 0) return EXACT_POINTS;
  return distance === 1 ? ADJACENT_POINTS : 0;
}
