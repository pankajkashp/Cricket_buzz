import type { z } from 'zod';

export type LlmRequest = {
  /** 'fast' = small model for short, frequent work; 'smart' = larger model for questions and summaries. */
  tier: 'fast' | 'smart';
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  /** When given, the model is asked to answer with JSON of this shape. Still validate the answer. */
  jsonSchema?: z.ZodType;
};

/** The only door to an AI service. Rejects with AiUnavailableError when there is no answer. */
export interface LlmProvider {
  complete(request: LlmRequest): Promise<string>;
}

/** No key, quota used up, timeout or a provider error. Every caller needs a plan for this. */
export class AiUnavailableError extends Error {
  override name = 'AiUnavailableError';
}
