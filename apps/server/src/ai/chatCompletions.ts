import { z } from 'zod';
import { MemorySlidingWindow } from '../lib/slidingWindow';
import { AiUnavailableError, type LlmProvider, type LlmRequest } from './provider';

export type ChatCompletionsOptions = {
  name: string;
  baseUrl: string;
  apiKey: string;
  models: Record<LlmRequest['tier'], string>;
  requestsPerMinute: number;
};

const DEFAULT_COOLDOWN_MS = 30_000;
const Answer = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1) });

/** Client for the OpenAI-style chat completions API, which both Groq and Gemini offer. */
export class ChatCompletionsProvider implements LlmProvider {
  private readonly window: MemorySlidingWindow;
  /** After a 429 we stay quiet until this time, per model (each model has its own quota). */
  private readonly quietUntil = new Map<string, number>();

  constructor(private readonly options: ChatCompletionsOptions) {
    this.window = new MemorySlidingWindow(options.requestsPerMinute, 60_000);
  }

  async complete(request: LlmRequest): Promise<string> {
    const model = this.options.models[request.tier];
    if (Date.now() < (this.quietUntil.get(model) ?? 0)) throw this.unavailable('waiting after a rate limit');
    if (!(await this.window.hit(model)).allowed) throw this.unavailable('own requests-per-minute limit reached');

    let response: Response;
    let body: unknown;
    try {
      response = await fetch(`${this.options.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
        body: JSON.stringify(this.toBody(model, request)),
        signal: AbortSignal.timeout(request.timeoutMs),
      });
      body = await response.json();
    } catch (err) {
      throw this.unavailable(err instanceof Error ? err.name : 'network error');
    }

    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after'));
      this.quietUntil.set(model, Date.now() + (seconds > 0 ? seconds * 1000 : DEFAULT_COOLDOWN_MS));
    }
    if (!response.ok) throw this.unavailable(`HTTP ${response.status}`);
    const answer = Answer.safeParse(body);
    if (!answer.success) throw this.unavailable('empty answer');
    return answer.data.choices[0]!.message.content.trim();
  }

  private toBody(model: string, r: LlmRequest) {
    return {
      model,
      messages: [
        { role: 'system', content: r.system },
        { role: 'user', content: r.user },
      ],
      max_completion_tokens: r.maxTokens,
      temperature: r.temperature,
      reasoning_effort: 'low', // these are short tasks: answer quickly
      ...(r.jsonSchema && {
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'answer', strict: true, schema: z.toJSONSchema(r.jsonSchema) },
        },
      }),
    };
  }

  /** Never contains the key or the prompt, so it is safe to log. */
  private unavailable(reason: string) {
    return new AiUnavailableError(`${this.options.name}: ${reason}`);
  }
}
