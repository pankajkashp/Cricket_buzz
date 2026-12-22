import { z } from 'zod';

/** Match ids are short slugs like "demo". */
export const MatchId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid match id');
/** A ball sequence number. The upper bound is what a Postgres integer column can hold. */
export const Seq = z.coerce.number().int().min(0).max(2_147_483_647);

export const MatchParams = z.object({ id: MatchId });

export const BallsQuery = z.object({
  since: Seq.default(0),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

export const SimulateBody = z
  .object({ action: z.enum(['step', 'pause', 'resume', 'reset']).default('step') })
  .default({ action: 'step' });
