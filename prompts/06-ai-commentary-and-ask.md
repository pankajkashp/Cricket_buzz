# Phase 06 — AI commentary and "Ask the match" (M6 — 18 points)
Re-read PLAN.md §10. The walkthrough will ask "how do you stop the AI from inventing stats?" Every design choice here must make that answer easy.

## Part A — Commentary worker (`src/ai/commentary.ts`, `src/ai/worker.ts`)
- **The worker loop:**
  - It runs only on the leader instance (for now: always; G1 adds the lock).
  - It claims jobs with `UPDATE ... SET status='RUNNING' WHERE id IN (SELECT id FROM "AiJob" WHERE status='PENDING' AND "runAfter" <= now() ORDER BY id DESC LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`. This is safe with 2 instances. Explain `SKIP LOCKED`.
  - It processes **newest first**. If a job is older than 60 s, it writes the template line instead (stale commentary is useless and keeps us under quota).
- **The prompt input** is only the ball DTO's fields: striker, nonStriker, bowler names, `over.ball`, batRuns, extra, wicket, score after, freeHit, target/required.
  - System prompt rules:
    - one sentence, max 20 words, present tense, English
    - **use only the given facts**: no shot direction, fielder names, ground, crowd, records or stats beyond those given
    - an exclamation is allowed only for a wicket or a six
- **The validator:**
  - word count
  - every digit sequence in the output must be in the allowed set (the numbers from the DTO)
  - every capitalised name-like token must be one of the 3 player names or a team name
  - banned words list (e.g. "cover", "midwicket", "slip", "record", "career")
  - Fails → retry once at temperature 0 → else the template.
- **The template** `templateLine(dto)`, e.g. "Rao to Mehta, FOUR. 54/2 after 6.3." It covers every outcome type.
- **Saving and broadcasting:**
  - save `Commentary { source: AI|FALLBACK }`, unique per ball, so it is generated once and shared by all
  - publish `{type:"commentary", seq, text, source}`
- **Retries:** 429/timeout → `runAfter = now + backoff (2^attempts s, max 30 s)`, max 3 attempts → template. A crash mid-job: at startup, jobs stuck `RUNNING` for > 30 s go back to `PENDING`.
- **Budget note in the docs:**
  - ~24 balls/min ≈ 34,560/day
  - set `GROQ_RPM` below your quota; the template covers the rest
  - measure the real AI vs template share and record it in `docs/QUALITY.md`
- `GET /api/matches/:id/commentary?since=<seq>` returns stored lines (the UI uses it on load).
- **The never-blocks proof:** a test where the provider takes 10 s. The ball broadcast timing is unaffected and the commentary arrives later.

## Part B — Ask the match (`src/modules/ask/`)
- **`intents.ts`:** a Zod discriminated union of supported intents with params:
  - `TOP_SCORER {innings?}`
  - `PLAYER_RUNS {player}`, `PLAYER_SIXES {player}`, `PLAYER_FOURS {player}`
  - `PLAYER_BOWLING {player}`
  - `TOP_WICKET_TAKER {innings?}`
  - `CURRENT_SCORE`
  - `RUN_RATE`
  - `REQUIRED_RUNS`, `REQUIRED_RATE`
  - `RUNS_IN_LAST_N_OVERS {n 1..10}`
  - `HIGHEST_STRIKE_RATE {minBalls default 10}`
  - `BEST_ECONOMY {minOvers default 1}`
  - `CURRENT_PARTNERSHIP`
  - `FALL_OF_WICKETS`
  - `MATCH_RESULT`
  - `UNSUPPORTED {reason}`
- **`guard.ts`:**
  - length ≤ 300, strip control characters
  - per-user limit (from Phase 05)
  - an injection heuristic: "ignore previous", "system prompt", "you are now" → still classify, but never follow
- **`classify.ts`:**
  - LLM (smart model, temperature 0, JSON) with the intent list, the roster names for the current game, and few-shot examples, including Hinglish ("sabse zyada runs kisne banaye?")
  - The question goes inside `<question>` tags as data
  - Zod-parse it. Invalid → `UNSUPPORTED`
- **`resolvePlayer.ts`:** fuzzy-match the name against the current game roster (case/space-insensitive, initials, Levenshtein ≤ 2).
  - Ambiguous → ask a clarification ("Did you mean A or B?").
  - Not found → refuse.
- **`queries.ts`:**
  - One **fixed** function per intent, using Prisma over Ball/Innings/Game for the **current game** (state the scope in the answer).
  - Returns `{ facts: Record<string, string|number>, evidenceSeqs: number[] }`.
  - **The LLM never writes SQL.**
- **`answer.ts`:**
  - The LLM phrases a ≤ 2 sentence answer from `facts` only (JSON in, text out).
  - **Post-check:** every number in the answer must appear in `facts`, and the player names must be in facts. Fails → the deterministic `templateAnswer(intent, facts)`.
  - If the AI is unavailable → the template answer (the facts are still correct, so the feature degrades gracefully).
- **The endpoint:** `POST /api/matches/:id/ask` (requireAuth recommended; public is fine if you limit by IP — decide and document) with `{ question }` → `{ answer, intent, facts?, evidence?: [{ seq, over, text }] }`. `answer` is always present.
- **Refusals:** for UNSUPPORTED or out-of-scope questions (weather, other matches, predictions of the future, personal data), politely say what it *can* answer, with 2 example questions.

## Part C — Tests
- Commentary:
  - the validator rejects invented numbers, fielder words and unknown names
  - the template covers every outcome
  - the worker retries, then falls back
  - `SKIP LOCKED` claiming with 2 workers processes each job once
- Ask (the LLM stubbed **in tests only**):
  - for each intent, the query function returns correct numbers on a seeded game; verify against a hand-computed scorecard
  - an answer with an invented number → the template is used
  - an injection attempt → no rule-breaking output, intent UNSUPPORTED or a normal answer
  - an unknown player → refusal
  - Hinglish classification fixtures
- A live smoke test after deploy: ask 8 real questions, including 2 that must be refused, and paste the real answers into `docs/QUALITY.md`.

## Wrap up
- Explain the grounding pipeline end to end (a text diagram), why numbers are post-checked, and the cost/quota strategy.
- Security: prompt injection, data scope, rate limits.
- 6 walkthrough Q&As, including "how do you stop the AI from inventing stats" (a crisp 4-sentence answer).
- Commits:
  1. `feat(ai): async per-ball commentary worker with validation and factual fallback`
  2. `feat(ask): grounded ask-the-match with intent classification and verified answers`

Stop: "✅ Phase 06 complete — ab push kar do".
