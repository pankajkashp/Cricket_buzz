import { z } from 'zod';

export const MatchParams = z.object({ id: z.string().min(1).max(64) });

export const BallsQuery = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

export const SimulateBody = z
  .object({ action: z.enum(['step', 'pause', 'resume', 'reset']).default('step') })
  .default({ action: 'step' });
