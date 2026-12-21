# Phase 07 — Web app foundation and design system
Read `docs/DESIGN.md` completely before writing any UI. If a frontend-design skill (or any design skill I've added) is available, use it — but **DESIGN.md wins** on every conflict. Run the DESIGN.md §10 checklist at the end.

## Part A — App setup (`apps/web`)
- **Stack and wiring:**
  - Vite + React + TypeScript (strict)
  - Tailwind CSS with the DESIGN.md tokens as CSS variables (`--bg`, `--surface`, `--raise`, `--line`, `--text`, `--muted`, `--live`, `--four`, `--six`, `--wkt`, `--extra`, `--on-fill`) for both Night and Day themes
  - Tailwind theme mapped to them; spacing scale limited to 4/8/12/16/24/32/48
- **Fonts and dependencies:**
  - self-hosted via Fontsource: Saira Condensed (700–800, incl. italic), Archivo (400–700)
  - preload the display font
  - **no Inter/Roboto**
  - Radix primitives (Tabs, Dialog, Toast, VisuallyHidden). Copy shadcn components only if needed, then restyle them to DESIGN.md (no default shadcn look).
- **Data and state:**
  - TanStack Query for REST, Zustand for the live match store
  - routing: React Router with routes `/`, `/login`, `/signup`, `/match/:id` (tabs: live, scorecard, predict, chat, ask), `/profile`, `/admin`
- **Dev server:** the Vite proxy for `/api` and `/ws` to the server.
- **Production:** the server serves `apps/web/dist` statically with an SPA fallback (excluding `/api` and `/ws`), plus cache headers: hashed assets immutable, `index.html` no-cache. Update the Dockerfile to build the web too.

## Part B — Core client libraries
- **`lib/api.ts`:**
  - a fetch wrapper that adds the Bearer token
  - parses the `{error:{code,message}}` shape into a typed `ApiError`
  - handles 401 by logging out
- **`lib/auth.ts`:**
  - a token in memory + `localStorage` (explain the XSS trade-off vs httpOnly cookies and why the contract forces Bearer)
  - an `useAuth` hook
- **`lib/ws.ts`, the `MatchSocket` class — this is the client half of M3:**
  - connect to `/ws?matchId&since=lastSeq` (+ token if logged in)
  - **apply a ball only if `seq === lastSeq + 1`**
  - if `seq <= lastSeq` → ignore it (duplicate)
  - if `seq > lastSeq + 1` → pause applying, fetch `/balls?since=lastSeq`, apply them in order, then resume (gap fill)
  - persist `lastSeq` + the last scoreboard snapshot to `localStorage` (used for the offline view)
  - heartbeat ping every 20 s; on close → reconnect with exponential backoff + jitter (0.5 s → 15 s cap)
  - status: `connecting | live | reconnecting | offline`, with `navigator.onLine` listeners
  - routes non-ball messages to store handlers
  - unit-test it with a fake WebSocket: gaps, duplicates, out-of-order, reconnect
- **`store/match.ts` (Zustand):**
  - `state` (the scorecard snapshot from `/state`), `balls` (the last 300), `commentaryBySeq`, `connection`
  - `applyBall(dto)` updates the scoreboard incrementally from the DTO's `score` and the players. **Every 6th ball or on events, it re-syncs from `/state`** to guarantee correctness.

## Part C — Shell and the signature components
- **The app shell:**
  - mobile: a sticky header scoreboard + a bottom tab bar (Live, Scorecard, Predict, Chat, Ask) with safe-area padding
  - desktop ≥ 1024: the 3-column layout from DESIGN.md §4, with the bottom bar hidden
- **`<Wordmark/>`:** the SVG seam mark + "KRIKBUZZ". Also generate the favicon, the PWA icons (192/512/maskable) and the OG image from it.
- **`<Scoreboard/>`:**
  - full and collapsed states exactly as DESIGN.md §4
  - the digit-roll animation on change
  - the LIVE pill tied to the connection status
- **`<OverStrip/>`:**
  - 6 pips with the notation rules
  - `aria-label` such as "Over 16: dot, 1, four, wicket, wide, 2"
  - pip animations with the reduced-motion fallback
- **`<ConnectionBar/>`:** the reconnecting/offline/back-live messages from DESIGN.md §7.
- **`<LiveAnnouncer/>`:** one polite aria-live region; announces only wickets, boundaries and over summaries.
- **The state components** `<Skeleton/>`, `<EmptyState illustration=.../>`, `<ErrorState onRetry/>`, plus the empty-state SVG illustrations (stumps, seam, chat bubble with a seam).
- **`<TeamCrest/>`:** a monogram shield from the team code + tint.
- **Auth pages:**
  - login and signup with proper labels
  - inline field errors from the Zod-mirrored client validation
  - server errors mapped (409 email taken, 401 invalid)
  - a submit loading state, and a redirect back to where the user came from

## Part D — Verify
- `npm run build` → report the gzip size of the initial JS (target ≤ 200 kB).
- Run it locally against the server and take screenshots at 390×844 and 1440×900 (Playwright screenshot script `apps/web/scripts/shots.ts`). Describe what you see honestly against the DESIGN.md §10 checklist, and fix the gaps.
- Keyboard-only pass: tab through the shell and report it.

## Wrap up
- Explain the client sync algorithm (dedupe, gap fill, reconnect) — the walkthrough will ask about it from the client side too.
- Explain the design tokens and why the choices satisfy the 10K checklist.
- Commits:
  1. `feat(web): vite app with design tokens, fonts and app shell`
  2. `feat(web): match socket with dedupe, gap-fill and reconnect + scoreboard and over strip`

Stop: "✅ Phase 07 complete — ab push kar do".
