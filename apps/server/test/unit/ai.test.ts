import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FallbackProvider } from '../../src/ai';
import { ChatCompletionsProvider } from '../../src/ai/chatCompletions';
import { completeJson } from '../../src/ai/json';
import { AiUnavailableError, type LlmProvider } from '../../src/ai/provider';

const request = { tier: 'fast', system: 's', user: 'u', maxTokens: 50, temperature: 0, timeoutMs: 500 } as const;
const answering = (text: string): LlmProvider => ({ complete: () => Promise.resolve(text) });
const failing: LlmProvider = { complete: () => Promise.reject(new AiUnavailableError('down')) };

let server: http.Server | undefined;
afterEach(() => server?.close());

/** A local HTTP server that plays the AI service. */
async function fakeService(handler: http.RequestListener, requestsPerMinute = 100) {
  server = http.createServer(handler);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return new ChatCompletionsProvider({ name: 'fake', baseUrl, apiKey: 'secret-key', models: { fast: 'f', smart: 's', bulk: 'b' }, requestsPerMinute });
}
const ok = (res: http.ServerResponse, content: string) => res.end(JSON.stringify({ choices: [{ message: { content } }] }));

describe('ChatCompletionsProvider', () => {
  it('sends the key and the prompt, returns the text', async () => {
    let seen = { auth: '', body: '' };
    const llm = await fakeService(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      seen = { auth: req.headers.authorization!, body };
      ok(res, ' hello ');
    });
    expect(await llm.complete({ ...request, jsonSchema: z.object({ a: z.number() }) })).toBe('hello');
    expect(seen.auth).toBe('Bearer secret-key');
    expect(JSON.parse(seen.body)).toMatchObject({ model: 'f', response_format: { type: 'json_schema' } });
  });

  it('gives up after the timeout', async () => {
    const llm = await fakeService(() => undefined); // never answers
    const started = Date.now();
    await expect(llm.complete({ ...request, timeoutMs: 100 })).rejects.toThrow(AiUnavailableError);
    expect(Date.now() - started).toBeLessThan(400);
  });

  it('after a 429 it stays quiet for retry-after, for that model only', async () => {
    let calls = 0;
    const llm = await fakeService((_req, res) => {
      calls += 1;
      res.writeHead(429, { 'retry-after': '60' }).end('{}');
    });
    await expect(llm.complete(request)).rejects.toThrow('429');
    await expect(llm.complete(request)).rejects.toThrow('waiting after a rate limit');
    expect(calls).toBe(1);
    await expect(llm.complete({ ...request, tier: 'smart' })).rejects.toThrow('429');
  });

  it('respects its own requests-per-minute limit and never puts the key in an error', async () => {
    const llm = await fakeService((_req, res) => ok(res, 'x'), 1);
    await llm.complete(request);
    const err = await llm.complete(request).catch((e: Error) => e);
    expect(String(err)).toContain('limit');
    expect(String(err)).not.toContain('secret-key');
  });
});

describe('FallbackProvider', () => {
  it('uses the next provider when one is down', async () => {
    expect(await new FallbackProvider([failing, answering('second')]).complete(request)).toBe('second');
  });

  it('is unavailable without any provider', async () => {
    await expect(new FallbackProvider([]).complete(request)).rejects.toThrow('no AI key configured');
  });
});

describe('completeJson', () => {
  const schema = z.object({ n: z.number() });
  it.each([
    ['plain', '{"n":1}', { n: 1 }],
    ['in a code block', '```json\n{"n":1}\n```', { n: 1 }],
    ['wrong type', '{"n":"1"}', null],
    ['not JSON', 'sorry', null],
  ])('%s', async (_name, text, expected) => {
    expect(await completeJson(answering(text), schema, request)).toEqual(expected);
  });
});
