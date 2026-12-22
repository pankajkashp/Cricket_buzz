import { z } from 'zod';
import { OVERS_PER_INNINGS } from '../../cricket/engine';
import { BUCKETS } from './scoring';

export const PredictionBody = z.object({
  innings: z.literal([1, 2]),
  over: z.number().int().min(0).max(OVERS_PER_INNINGS - 1), // 0-based, like Ball.over
  bucket: z.enum(BUCKETS),
});

export type PredictionInput = z.infer<typeof PredictionBody>;
