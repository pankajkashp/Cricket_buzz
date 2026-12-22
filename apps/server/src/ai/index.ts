import type { Config } from '../config';
import { ChatCompletionsProvider } from './chatCompletions';
import { AiUnavailableError, type LlmProvider, type LlmRequest } from './provider';

const MIN_USEFUL_MS = 300;

/** Tries each provider in order within ONE shared time budget. No providers = always unavailable. */
export class FallbackProvider implements LlmProvider {
  constructor(private readonly providers: LlmProvider[]) {}

  async complete(request: LlmRequest): Promise<string> {
    const deadline = Date.now() + request.timeoutMs;
    const reasons: string[] = [];
    for (const provider of this.providers) {
      const timeoutMs = deadline - Date.now();
      if (timeoutMs < MIN_USEFUL_MS) break;
      try {
        return await provider.complete({ ...request, timeoutMs });
      } catch (err) {
        if (!(err instanceof AiUnavailableError)) throw err;
        reasons.push(err.message);
      }
    }
    throw new AiUnavailableError(reasons.join('; ') || 'no AI key configured');
  }
}

/** Groq first, then Gemini, each only when its key is set. */
export function createLlm(config: Config): LlmProvider {
  const providers: LlmProvider[] = [];
  if (config.GROQ_API_KEY) {
    providers.push(
      new ChatCompletionsProvider({
        name: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: config.GROQ_API_KEY,
        models: { fast: config.GROQ_MODEL_FAST, smart: config.GROQ_MODEL_SMART, bulk: config.GROQ_MODEL_BULK },
        requestsPerMinute: config.GROQ_RPM,
      }),
    );
  }
  if (config.GEMINI_API_KEY) {
    providers.push(
      new ChatCompletionsProvider({
        name: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        apiKey: config.GEMINI_API_KEY,
        models: { fast: config.GEMINI_MODEL, smart: config.GEMINI_MODEL, bulk: config.GEMINI_MODEL },
        requestsPerMinute: config.GEMINI_RPM,
      }),
    );
  }
  return new FallbackProvider(providers);
}
