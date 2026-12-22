import type { z } from 'zod';
import type { LlmProvider, LlmRequest } from './provider';

/** Asks for JSON and validates it. Returns null when the answer does not fit the schema. */
export async function completeJson<T>(
  llm: LlmProvider,
  schema: z.ZodType<T>,
  request: Omit<LlmRequest, 'jsonSchema'>,
): Promise<T | null> {
  const text = await llm.complete({ ...request, jsonSchema: schema });
  try {
    // Some models wrap the JSON in a ```json block or add a sentence: take the outermost { ... }.
    const parsed = schema.safeParse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
