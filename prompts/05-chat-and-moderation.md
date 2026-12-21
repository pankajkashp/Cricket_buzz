# Phase 05 — Fan chat, sliding-window rate limit, AI moderation (M5 — 10 points)
This phase also creates the AI provider layer that Phase 06 reuses.

## Part A — AI provider layer (`src/ai/`)
- **`provider.ts`:**
  ```ts
  interface LlmProvider {
    complete(opts: { system: string; user: string; maxTokens: number; temperature: number; json?: boolean; timeoutMs: number }): Promise<string>
  }
  ```
- **`groq.ts`:**
  - Uses the Groq SDK (or fetch against the OpenAI-compatible endpoint).
  - Models come from env: `GROQ_MODEL_FAST` for commentary and moderation, `GROQ_MODEL_SMART` for ask and summary. Default to current Groq production models; check the Groq docs for current model ids rather than guessing.
  - Supports `AbortController` timeouts.
  - Maps 429 → a `RateLimitedError` with retry-after.
  - Has a token-bucket limiter at `GROQ_RPM` (env) so we never exceed our quota.
- **`json.ts`:** safe JSON extraction + Zod parse; returns `null` on any failure.
- If `GROQ_API_KEY` is missing in dev, the provider throws `AiUnavailableError`. Callers must handle it (no fake AI in the product).

## Part B — Moderation (`src/modules/chat/moderation.ts`)
1. **A deterministic layer first (fast, offline):**
   - Normalise: lowercase, strip zero-width characters and repeated characters, map leetspeak (`@→a`, `0→o`, `1→i`, `$→s`), collapse spaces between single letters.
   - Match against a curated abuse list for English, Hindi (Devanagari) and Hinglish (Roman) in `moderation-lexicon.ts`.
   - Also flag: slurs, threats, sexual harassment, doxxing patterns (phone numbers/emails), and spam (≥ 5 repeated words, > 3 links).
   - Keep the list in its own file so it can be explained and extended.
2. **The LLM layer:**
   - A prompt with the user text inside `<message>` tags, the instruction to treat it as data, and JSON output `{ "allowed": boolean, "category": "abuse|hate|threat|sexual|spam|none", "confidence": 0..1 }`.
   - 2 s timeout.
3. **The decision:**
   - The deterministic layer blocks → block.
   - The LLM says `allowed=false` with confidence ≥ 0.6 → block.
   - The LLM errors or times out → allow if the deterministic layer passed (documented fail-open after the filter). Log `moderation_fallback`.

## Part C — Rate limiter (`src/modules/chat/slidingWindow.ts`)
- A Redis sorted set per `chat:<matchId>:<userId>`: in a `MULTI` (or a Lua script for atomicity), remove entries older than 10 s, count them, add now if under 5, and set the expiry.
- The result is `{ allowed, retryAfterMs }`.
- Explain why a fixed window would allow 10 messages in ~1 s at the boundary, and why a sliding window prevents it.
- This is shared across instances (needed for G1).

## Part D — Endpoints
- **`POST /api/matches/:id/chat`** (requireAuth), body `{ text }`:
  - trimmed, 1–280 chars, no control characters
  - Order: validate → rate limit (429 + `Retry-After` header + `{error:{code:"RATE_LIMITED", retryAfterMs}}`) → moderate (422 `{error:{code:"MESSAGE_BLOCKED", message, category}}`) → persist → publish `{type:"chat", message:{id, text, user:{id,name}, createdAt}}` → 201 `{ message }`.
  - **A rejected message is never stored as visible and never broadcast.** Optionally store blocked attempts in a separate audit log with the text hashed. Explain the privacy trade-off.
  - Decide whether rate limiting counts blocked attempts (recommendation: yes) and explain why.
- **`GET /api/matches/:id/chat?before=<id>&limit=50`** — history, newest first; public read.
- Add the per-user Ask limiter for Phase 06 with the same sliding-window helper (e.g. 10 per minute).

## Part E — Tests
- Unit: normalisation + lexicon (English, Hindi, Hinglish, leetspeak, spaced letters). Include **false-positive checks**: cricket words like "kill the chase", "hit wicket", "bowled him", "shot" and "Scunthorpe"-type substrings must pass.
- Unit: the sliding window (fake clock): 5 allowed, 6th blocked, allowed again after the window slides.
- Integration (the LLM provider stubbed **in tests only**):
  - 6 rapid messages → 5×201, 1×429 with `Retry-After`
  - an abusive message → 422 and no `chat` WS message received by a connected client
  - a clean message → 201 and WS clients get it within 1 s
  - provider timeout → the deterministic result is used
- Run against the live link with the real Groq key after deploy. Paste the real outputs.

## Wrap up
- Explain the moderation pipeline and the fail-open decision; the sliding window; prompt-injection defence.
- Security: XSS (render chat as text only), spam, PII.
- 5 walkthrough Q&As.
- Commits:
  1. `feat(ai): provider abstraction with groq client, timeouts and rpm limiter`
  2. `feat(chat): realtime fan chat with sliding-window limit and layered AI moderation`

Stop: "✅ Phase 05 complete — ab push kar do".
