# Krikbuzz Live — Design Spec

Written against "The $10K Checklist": point of view, typography, restrained colour, hierarchy, intentional imagery, whispering motion, a phone layout designed for the phone, and the invisible expensive stuff. Every UI prompt must follow this file. If a design choice isn't covered here, choose the quieter option.

---

## 1. Point of view — "Powerplay"
- **The concept:** a T20 broadcast graphics package, rebuilt for a phone. Bold, fast, a little loud where cricket is loud (sixes, wickets) and quiet everywhere else.
  - **Broadcast:** a slanted scorebug with the batting team's colour block, big condensed italic numbers, a stat ticker (CRR · Req RR · Need).
  - **Restraint:** warm near-black (night) or warm off-white (day). No blue, no gradients, no glass, no glow cards, no emoji, no stock photos.
- **The signature element: the "This over" strip.** One chip per delivery, each ball type with its own look (§3). People should recognise the app from this strip alone. It appears in the scorebug and as the pip in every feed row.
- **Slant motif:** one 6–14 px diagonal cut used on the team flag, the LIVE tag, WICKET/SIX tags and the active-tab bar. Nowhere else.

---

## 2. Typography
Self-host via Fontsource (latin subset, `font-display: swap`, preload the display font). Neither Inter nor Roboto anywhere.

| Role | Font | Use |
|---|---|---|
| Display / numbers | **Saira Condensed** 700–800, italic for scores and headings | score `154-3`, overs, ticker values, section titles, tags, bucket buttons |
| Body / UI | **Archivo** 400–700 | commentary, chat, labels, buttons |
| Data | Archivo or Saira with `font-variant-numeric: tabular-nums` | scorecards, leaderboard, rates |

Type scale (mobile → desktop):

| Element | Size | Style |
|---|---|---|
| Score | 60 → 76 px | Saira Condensed 800 italic |
| Ticker values | 22 px | Saira Condensed 800 |
| H2 section | 26 → 30 px | Saira Condensed 800 italic, uppercase |
| Body | 15 → 16 px / 1.5 | Archivo 400 |
| Labels | 13 px | Saira Condensed 700, uppercase, tracking +0.1em |

Rules: hierarchy from size and weight; at most 3 sizes on one card.

---

## 3. Colour — 2 neutrals + 5 signals, each with one job
Components use tokens only, never raw hex. Night is the default dark theme, Day the light theme.

| Token | Night | Day | Job |
|---|---|---|---|
| `--bg` | `#0F0D0B` | `#F6F3EE` | page |
| `--surface` | `#1A1714` | `#FFFFFF` | scorebug, cards, inputs |
| `--raise` | `#24201C` | `#EFEAE2` | "This over" panel, unselected buttons |
| `--line` | `#2E2924` | `#E2DBD0` | 1 px rules |
| `--text` | `#F5F1EA` | `#14110E` | primary text, numbers |
| `--muted` | `#A39A8C` | `#5E564B` | labels, secondary |
| `--live` | `#C6F432` lime | `#387400` | LIVE tag, connected, your pick, primary button, active tab |
| `--four` | `#FFB000` amber | `#9A5A00` | boundary four |
| `--six` | `#FF2D87` pink | `#C8115F` | six |
| `--wkt` | `#FF4433` red | `#C42A1C` | wicket, errors, blocked chat |
| `--extra` | `#FF8A3D` orange | `#A84A00` | wide, no-ball |
| `--on-fill` | `#0F0D0B` | `#FFFFFF` | text on a filled signal |

Measured WCAG contrast (formula, not guessed): every signal is ≥ 5.1 : 1 on Night bg/surface and ≥ 4.8 : 1 on Day; `--on-fill` text on every filled signal is ≥ 5.5 : 1 (Night) and ≥ 5.3 : 1 (Day). All pass AA.

**Ball chips ("This over" + feed pips):**
| Ball | Look |
|---|---|
| dot | plain chip with the stitched seam of a cricket ball in `--muted` (aria-label "dot ball") |
| 1 / 2 / 3 | plain chip, the number |
| 4 | filled `--four`, "4" |
| 6 | filled `--six`, "6", plus a 2 px ring (the only "loud" chip) |
| W | filled `--wkt`, "W" |
| wd / nb | dashed `--extra` outline, runs + superscript `wd`/`nb` |
| upcoming | dashed empty chip |
The strip header shows the bowler and the over's running total; the feed shows an "End of over N · X runs" divider.

**Team identity:** each fictional team has one tint from the seed data, used as the ground of the score itself (scorebug and the home page board, white text, contrast-checked) and as a 3 px bar elsewhere. So the page changes colour with the batting side.

**Chance to win and "How the match swung":** the one place where both team tints stand side by side. The names and percentages are always written next to them, because two tints can look alike. On the graph the side that batted first is above the 50 % line, the other one below; the line itself is `--text`, and the turning points are numbered marks that repeat in the list.

### Themes
- Default **Auto** follows `prefers-color-scheme`; a 3-way control (Auto · Day · Night) overrides it and is saved in `localStorage` (`kb-theme`).
- An inline script in `index.html` sets `data-theme` on `<html>` **before first paint** (no flash). `color-scheme` is set per theme. Two `<meta name="theme-color">` tags with `media` queries, updated on override.
- Both themes in code: `apps/web/src/styles/`.

---

## 4. Layout and hierarchy

### Mobile (designed first, 360–430 px)
1. **Sticky scoreboard (≈ 132 px, collapses to 64 px on scroll).** Full and collapsed states, top to bottom:

   | Row | Full | Collapsed |
   |---|---|---|
   | 1 | Team flag (slanted, team tint) + `154-3` (display italic) + `16.4` + LIVE tag | `154-3 · 16.4` + This over strip only |
   | 2 | Ticker: CRR · Req RR · Need runs / balls (Saira 800, tabular) | — |
   | 3 | Current batters `Name 45* (31)` and `Name 12 (9)`, plus bowler `Name 2.2-0-19-1` | — |
   | 4 | This over strip (bowler, chips, running total) | This over strip |

2. **Bottom tab bar (thumb zone, 56 px + safe-area):** Live · Scorecard · Predict · Chat · Ask. Lucide icons + labels. The active tab has a `--live` underline, not a filled pill.
3. **Live tab:** the ball-by-ball feed, newest first.
   - Each row: `16.2` in a tabular Saira column, a ball chip, then the commentary text.
   - Wickets get a red 2 px left rule. Boundaries get an amber one.
   - Only the latest 5 balls are written out. Every finished over is one line of chips with its runs; a tap opens its balls.
   - The AI text fades in under the ball row when it arrives. Before that, a skeleton line is shown.
4. **Predict tab:**
   - One question: "Over 17 — how many runs?"
   - 3 large segmented buttons `0–5 · 6–10 · 11+`, each ≥ 56 px tall.
   - A countdown chip "locks when 17.1 is bowled".
   - Below: "Your picks" history (✓ +10 / ~ +3 / ✗ 0 / void) and the leaderboard top 10 with your rank pinned.
5. **Chat tab:**
   - The message list plus a composer pinned above the keyboard.
   - Blocked messages show inline in `--wkt` ("Not sent — breaks chat rules").
   - The rate limit shows a countdown on the send button.
6. **Ask tab:**
   - Suggested question chips (from the supported intents).
   - Answers in a scorebook-style card. A "Show supporting deliveries" toggle lists the seq rows.
   - A voice button (bonus).

### Desktop (≥ 1024 px) — a different composition, not a stretched phone
- A 12-column grid, max width 1280.
  - Left 3 cols: the scoreboard (non-sticky, full) + predict panel.
  - Centre 6 cols: the feed / scorecard tabs.
  - Right 3 cols: chat with Ask as a tab.
- The bottom nav is hidden. Top bar: wordmark, connection health, profile.

### Scorecard (both)
- A batting table: Batter · R · B · 4s · 6s · SR, with the dismissal text in muted on the second line.
- A bowling table: O · M · R · W · Econ.
- Fall of wickets as a single line of `score-wkt (player, over)`.
- Rules are 1 px `--line`. No zebra stripes. Numbers are right-aligned and tabular.
- Extra visuals (Phase 8 if time allows): a run chart per over (bars, amber for overs with boundaries) and a worm chart for innings 2 vs innings 1. Follow the `dataviz` rules: same palette, no gridline clutter.

### Spacing
A 4 px base. Use only the tokens 4, 8, 12, 16, 24, 32, 48. Card padding is 16 on mobile and 24 on desktop. Radius: 10 px for surfaces, 999 px for pills. **Prefer rules and spacing over boxes.** Not every group needs a card.

---

## 5. Imagery with intent
No photos. All visuals are drawn as SVG in our own style:
- **The wordmark:** "KRIKBUZZ" + "LIVE" in Saira Condensed 800 italic, "LIVE" in `--live`. The icon is a slanted "K" on `--bg` with a lime cut (favicon/PWA).
- **Team crests:** a monogram shield SVG generated from the team code + tint. Same template for all 4 fictional teams.
- **Empty states:** a single-line SVG illustration in `--line` + `--muted`, e.g. stumps for "No balls yet", a ball seam for "No chat yet". One per state, consistent stroke width 1.5.
- **Wicket moment:** the stumps icon briefly tilts (see Motion).

---

## 6. Motion that whispers (Motion library)
| Moment | Motion | Duration |
|---|---|---|
| Score number change | vertical digit roll on the changed digits only | 220 ms, ease-out |
| New ball in feed | slide down 8 px + fade from 0 | 180 ms |
| New chip in This over strip | scale 0.6 → 1 | 160 ms |
| Boundary | the chip gets one ring pulse in its colour | 400 ms, once |
| Wicket | the score row gets one red underline sweep; the stumps icon tilts 8° and back | 500 ms, once |
| Prediction lock | the buttons desaturate with a lock icon cross-fade | 200 ms |
| Between two balls (the pitch) | first second: the shot and its result; then the bowler's run-up to the bat. A picture only, the score never waits for it | 2.4 s |
| Tab change | cross-fade 120 ms, no sliding pages | |

Rules:
- `prefers-reduced-motion: reduce` → every one of these becomes an instant change. The wicket/boundary still announce via the aria-live region.
- No scroll-triggered fade-ups, no parallax, no infinite pulsing (the LIVE dot may "breathe" at most every 2 s, and is static under reduced motion).

---

### 6b. Animation tools — what we use and why (researched 21 Dec)
Budget rule: nothing heavy on the match screen's first load (initial JS ≤ 200 kB gzip, LCP < 2 s on 4G). Anything extra is lazy-loaded after the scoreboard is live, and is off under `prefers-reduced-motion`.

| Tool | Decision | Reason |
|---|---|---|
| **Motion** (already in the stack) + our own SVG | **Main tool** for every micro-interaction and the SIX / WICKET / FOUR celebrations (chip burst, slant-tag sweep, stumps tilt) | zero extra download, fully explainable code |
| **Rive** (`@rive-app/canvas-lite`, ~44 kB gzip JS + a separate WASM fetch) | **Optional, one moment only**: a full-screen 1.2 s celebration for a SIX or WICKET, lazy-loaded after first paint, only if we have an original `.riv` file | state machines are great for sports moments; lite runtime is small, but the WASM is an extra request |
| **Shader gradient** | **Home / login hero only**: a tiny hand-written WebGL fragment shader (~2 kB) of moving "floodlight" haze in the theme colours; static CSS fallback | the shadergradient package pulls three.js (too heavy); never on the match screen |
| **Lottie** | **Skip** | dotLottie's WASM is ~500 kB; everything we need is simpler in Motion/SVG |
| **Spline** (3D) | **Skip** | runtime alone is ~548 kB gzip plus the scene; kills the speed budget on phones |
| **Icons8** | **Skip** | free use requires a visible Icons8 link on every page; we use Lucide (MIT) + our own SVGs |

App icon: `docs/brand/app-icon.svg`, a slanted lime "K" with a red cricket ball (seam tilted), full-bleed so it also works as the maskable PWA icon.

---

## 7. States (every data view must have all of them)
- **Loading:** skeletons shaped like the real content (score digits, feed rows). Not spinners, except inside buttons.
- **Empty:** the illustration + one sentence + an optional action ("Be the first to predict over 4").
- **Error:** an inline message with a Retry button. A toast is only for transient actions.
- **Offline / reconnecting:** a slim bar under the scoreboard:
  - "Reconnecting… showing last known score from 21:14"
  - then "Back live — caught up 7 balls" (from `replay_complete`).
- **Success:** a quiet inline confirmation ("Locked in: 6–10 for over 17").

---

## 8. Accessibility and invisible quality (the expensive stuff)
- **Semantic structure:**
  - semantic HTML: `header`, `nav`, `main`, `section` with headings
  - tables use `<table>` with `<th scope>`
  - buttons are real `<button>`s
- **Screen readers and keyboard:**
  - **one polite `aria-live` region** that announces only wickets, boundaries, and the over summary. Never every ball, which would be noisy.
  - a visible focus ring: 2 px `--live` outline with a 2 px offset
  - full keyboard operation: tabs use arrow keys (Radix Tabs), Enter sends chat, Esc closes sheets
  - tap targets ≥ 44 px
  - labels on all inputs; the icon-only buttons have `aria-label`
- **Load performance:**
  - initial JS ≤ 200 kB gzip; code-split the Scorecard charts and Ask voice
  - LCP < 2 s on mid-range 4G (Lighthouse mobile)
- **Meta:**
  - real meta tags: title, description, theme-color per scheme (`#0F0D0B` night, `#F6F3EE` day), OG image (a static PNG of the wordmark + This over strip)
  - a manifest
  - `lang="en"`
- **Targets:** Lighthouse mobile — Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95.

---

## 9. Voice and copy
- Short, confident, cricket-literate: "Need 27 off 22", "Locked in", "Over 17 opens now".
- No exclamation marks except for a wicket or a six in the commentary.
- Errors say what happened and what to do: "Too fast — you can send again in 4 s".

---

## 10. Review checklist (run before calling any UI phase done)
- [ ] Is the This over strip visible on every live view?
- [ ] Are only the 5 signal colours used, each for its one job (no blue anywhere)?
- [ ] Are there no Inter/Roboto, emoji, gradients or glass?
- [ ] Is the mobile screen composed on purpose (thumb zone, sticky score), not shrunk?
- [ ] Does every data view have loading, empty, error and offline states?
- [ ] Does keyboard-only use reach every action, with focus always visible?
- [ ] Does reduced motion work?
- [ ] Lighthouse mobile scores recorded in `docs/QUALITY.md` (real numbers only).
