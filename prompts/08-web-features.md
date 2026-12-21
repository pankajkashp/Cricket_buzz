# Phase 08 — All screens, states and accessibility (M7)
Follow `docs/DESIGN.md` §4–§9. Each screen must have loading, empty, error and offline states. No fake numbers anywhere: every number comes from the API/WS.

## Screens
1. **Home `/`:**
   - The wordmark.
   - The live match card (teams, score, over strip, "Watch live" CTA).
   - A short "How it works" (predict, chat, ask) written in the product's voice.
   - Sign in / Sign up.
   - No marketing fluff, no stock images.
2. **Live tab:**
   - The feed, newest first: `over.ball` column, pip, commentary.
   - The commentary skeleton until the `commentary` message arrives; a FALLBACK line looks identical (no need to expose the source to users).
   - Red/amber left rules for wickets/boundaries.
   - Virtualise if > 300 rows.
   - "New balls ↑" pill if the user scrolled down.
3. **Scorecard tab:**
   - Batting + bowling tables for both innings (semantic `<table>`); FOW; extras breakdown; partnership; target/required.
   - Charts (lazy-loaded Recharts): runs per over (amber bars for overs with a boundary) and the innings 2 worm vs innings 1.
   - Follow the dataviz guidance: same palette, minimal gridlines, accessible labels, and a data table alternative.
4. **Predict tab:**
   - **The open over:**
     - the question from `/predictions/window`
     - 3 segmented buttons, ≥ 56 px tall
     - a "locks when X.1 is bowled" chip
     - an optimistic submit with rollback
     - the locked state when the window moves
     - 409 handling with the server message
   - **History:** ✓ +10 / ~ +3 / ✗ 0 / void, plus accuracy % and the current streak (computed from real history).
   - **The leaderboard:** top 10 + my rank pinned; updates live from the `leaderboard` WS message; my row highlighted; a toast on `prediction_scored`.
   - **Logged-out view:** a sign-in prompt in place of the buttons.
5. **Chat tab:**
   - The list (newest at the bottom, auto-scroll only when at the bottom) and a composer pinned above the keyboard (`visualViewport` handling on iOS). The counter shows when ≥ 240 of the 280-character limit is used.
   - 429 → the send button shows a countdown from `retryAfterMs`.
   - 422 → an inline red "Not sent — breaks chat rules"; the text stays in the composer for editing.
   - Logged-out users can read but get a sign-in prompt.
   - Text is rendered as plain text only.
6. **Ask tab:**
   - suggestion chips for the supported intents
   - an input + submit; a loading line
   - the answer card in scorebook style
   - a "Show supporting deliveries" disclosure listing the evidence rows
   - a refusal shown as a neutral card with example questions
   - history of the session's Q&A
7. **Profile `/profile`:** name, email, role, my total points, accuracy, prediction history across games, sign out.
8. **Admin `/admin`:**
   - Only rendered for ADMIN (and the server enforces it anyway).
   - Simulator controls: step / pause / resume / reset, with a confirm dialog for reset.
   - Metrics from `/api/metrics`.
   - A fan who visits sees a 403 page, not a broken UI.
9. **Pages for 404, offline and error boundaries.**

## Accessibility and quality pass (required)
- Landmarks and a heading order per page; skip-to-content link.
- Tabs via Radix with arrow keys; focus management on tab change and dialog open/close.
- All icons labelled. Errors linked with `aria-describedby`. Live regions as in DESIGN.md.
- Reduced motion respected everywhere.
- Playwright e2e (3 tests): sign up → predict → see pending; chat send → appears; ask a question → answer shown. Plus an axe-core check on each tab (`@axe-core/playwright`) → zero serious/critical issues.
- Lighthouse mobile run on the deployed URL; record the **real** scores in `docs/QUALITY.md`.
- Screenshot script for all tabs at 390×844 and 1440×900; review against DESIGN.md §10 and fix the gaps.

## Wrap up
- A list of every screen and its states.
- Commits (one per screen group), e.g.:
  - `feat(web): live feed and scorecard with charts`
  - `feat(web): predictions panel, history and live leaderboard`
  - `feat(web): fan chat and ask-the-match UI`
  - `feat(web): profile and admin controls`
  - `test(web): e2e flows and axe accessibility checks`

Redeploy and smoke-test on a real phone.

Stop: "✅ Phase 08 complete — ab push kar do".
