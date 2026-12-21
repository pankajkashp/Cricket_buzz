# Phase 12 — Docs, final deploy, walkthrough prep (27 Dec — code freeze 6 PM)

## Part A — Documentation (accurate to the code as it is now; no aspirational claims)
- **`README.md`:**
  - what it is, a live link, a screenshot (mobile + desktop), the feature list mapped to M1–M7/G1/G2/bonus with a ✅/⚠️ status, the tech stack
  - quick start (docker compose, env, migrate, seed, dev)
  - scripts, testing, the deployment summary, design decisions (short), known limitations, and links to the docs
- **`docs/ARCHITECTURE.md`:** the diagrams (system, per-ball pipeline, replay sequence, leader election, AI grounding), module map, and the main trade-offs.
- **`docs/DATABASE.md`:** the ER diagram (Mermaid), each table and why its constraints/indexes exist, the migration and seed approach.
- **`docs/API.md`:** every endpoint with auth, body, responses and error codes, plus the WS message catalogue with examples.
- **`docs/TESTING.md`:** how to run each suite, and what the load test measures.
- **`docs/QUALITY.md`:** keep only real measured numbers, with the date and environment.
- **`docs/DEPLOYMENT.md`:** updated.
- **`docs/DECISIONS.md`:** the ambiguous requirements and what we chose (from PLAN.md §16, updated to match reality).

## Part B — Final deploy checklist (run on the live link, paste outputs)
- [ ] The health check is exact.
- [ ] The contract test passes against the live URL.
- [ ] The 50-client load test: 0 missing, 0 duplicates, max < 1000 ms.
- [ ] The reconnect replay test passes live.
- [ ] Seq grows steadily for 10 minutes (no stalls > 3 s — measure the max gap between ball `ts`).
- [ ] The admin can simulate; a fan gets 403.
- [ ] The AI commentary share (AI vs fallback) over the last 200 balls is recorded.
- [ ] Ask: 8 questions answered correctly / refused appropriately.
- [ ] Lighthouse mobile scores recorded.
- [ ] PWA offline + push + voice checked on a real phone.
- [ ] `.env` is not committed, the admin password is strong, and `JWT_SECRET` is long.

## Part C — Walkthrough prep (`docs/WALKTHROUGH.md`)
Write it for me (the developer) to study, in simple English with Hinglish hints where helpful:
1. **A 2-minute project pitch.**
2. **A guided code tour:** the 10 most important files in the order to explain them, with what to say for each.
3. **The 3 announced questions**, each with a 30-second answer and a 2-minute deep answer, pointing to the exact files/functions:
   - reconnect + missed balls
   - stopping AI invented stats
   - what breaks first at 100k fans (use our measured numbers)
4. **25 likely follow-up questions with answers**, for example:
   - why Postgres
   - why a transaction for seq
   - SKIP LOCKED
   - the sliding vs fixed window
   - the free hit rule
   - why the engine is pure
   - the JWT vs session trade-offs
   - fail-open moderation
   - pub/sub reliability
   - the leader lock split-brain
   - SW caching
   - the a11y choices
   - testing strategy
   - what you'd do with 1 more week
5. **"Lines I must understand":** list the tricky snippets (replay flush filter, seq allocation SQL, prediction lock transaction, scoring UPDATE, validator regex, leader Lua) with line-by-line explanations.
6. **Known limitations, stated honestly.**

Then quiz me: ask me 10 of those questions one by one, wait for my answer, and correct me.

Commits:
1. `docs: architecture, database, api, testing and decisions`
2. `docs: walkthrough guide and final quality report`

Stop: "✅ Phase 12 complete — final push kar do aur live link submit karo".
