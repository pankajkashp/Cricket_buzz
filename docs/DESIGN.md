# Krikbuzz Live — Design Spec

Written against "The $10K Checklist": point of view, typography, restrained colour, hierarchy, intentional imagery, whispering motion, a phone layout designed for the phone, and the invisible expensive stuff. Every UI prompt must follow this file. If a design choice isn't covered here, choose the quieter option.

---

## 1. Point of view — "Floodlit Scorebook"
- **The concept:** a night match under floodlights, read from a scorer's notebook.
  - **Floodlit:** deep navy night, one bright live green, crisp chalk-white numbers.
  - **Scorebook:** ruled lines, tabular figures, small-caps labels, dot-ball notation. The data *is* the decoration.
- **What it is not:**
  - no glassmorphism
  - no purple/blue gradients
  - no glowing cards
  - no emoji in the UI
  - no stock stadium photos
  - no generic "dashboard tiles"
- **The signature element:** the **over strip**, a horizontal row of 6 ball "pips" for the current over (`•` dot, `1` `2` `3`, `4` amber, `6` amber filled, `W` red, `wd`/`nb` small superscript). It appears in the sticky scoreboard and in history. People should recognise the app from this alone.

---

## 2. Typography
Self-host the fonts via Fontsource (no Google Fonts request, which helps the sub-2 s load). Use `font-display: swap` and preload the display font.

| Role | Font | Use |
|---|---|---|
| Display / numbers | **Big Shoulders Display** (600–800) | score `154/3`, over `16.2`, section titles, team short names |
| Body / UI | **Instrument Sans** (400/500/600) | commentary, chat, labels, buttons |
| Data | Instrument Sans with `font-variant-numeric: tabular-nums` | scorecards, leaderboard, rates |

Type scale (mobile → desktop):

| Element | Size | Style |
|---|---|---|
| Score | 56 → 72 px | Big Shoulders 800 |
| Overs / RR line | 15 px | tabular |
| H2 section | 22 → 26 px | Big Shoulders 700, tracking +0.02em, uppercase |
| Body | 15 → 16 px / 1.5 | |
| Labels | 12 px | Instrument Sans 600, uppercase, tracking +0.08em (scorebook small-caps feel) |

Rules:
- Hierarchy comes from size and weight, not colour.
- Never more than 3 sizes on one card.
- Neither Inter nor Roboto anywhere (including the fallback stack: `system-ui, sans-serif` is fine).

---

## 3. Colour — 2 neutrals + 3 signals, each with one job

| Token | Hex | Job | Contrast on bg |
|---|---|---|---|
| `--night` (bg) | `#0B1220` | page background | — |
| `--surface` | `#131B2C` | raised areas, sheets, inputs | — |
| `--line` | `#22304A` | 1 px rules and dividers (scorebook lines) | decorative |
| `--chalk` | `#EDF1F7` | primary text, numbers | 16.5 : 1 |
| `--chalk-muted` | `#8B96AA` | secondary text, labels | 6.3 : 1 |
| `--live` | `#2BD47D` | LIVE badge, connected state, correct prediction, primary button bg (with `--night` text) | 9.6 : 1 |
| `--boundary` | `#F5B83D` | 4s and 6s, streaks, highlights | 10.5 : 1 |
| `--wicket` | `#FF5A4E` | W, errors, blocked chat, destructive | 6.1 : 1 |

Rules:
- All of these pass WCAG AA for normal text on both `--night` and `--surface`.
- Text on filled signal colours uses `--night`.
- Team identity uses only the team's 3-letter code and a thin 3 px side bar in a desaturated team tint (defined in the seed data). The tint is never used as a fill.
- No other colours. If something needs emphasis, use weight or size.

Light theme: not needed. A dark theme only is a deliberate choice ("floodlit") — say so in the README.

---

## 4. Layout and hierarchy

### Mobile (designed first, 360–430 px)
1. **Sticky scoreboard (≈ 132 px, collapses to 64 px on scroll).** Full and collapsed states, top to bottom:

   | Row | Full | Collapsed |
   |---|---|---|
   | 1 | `IND·S 154/3` (display) with `16.2 ov` and the LIVE pill on the right | `154/3 · 16.2` + over strip only |
   | 2 | `CRR 9.43 · Target 181 · Need 27 off 22` (tabular, muted) | — |
   | 3 | Current batters `Name 45* (31)` and `Name 12 (9)`, plus bowler `Name 2.2-0-19-1` | — |
   | 4 | Over strip (6 pips) | Over strip (6 pips) |

2. **Bottom tab bar (thumb zone, 56 px + safe-area):** Live · Scorecard · Predict · Chat · Ask. Lucide icons + labels. The active tab has a `--live` underline, not a filled pill.
3. **Live tab:** the ball-by-ball feed, newest first.
   - Each row: `16.2` in a mono-width column, a pip, then the commentary text.
   - Wickets get a red 2 px left rule. Boundaries get an amber one.
   - The AI text fades in under the ball row when it arrives. Before that, a skeleton line is shown.
4. **Predict tab:**
   - One question: "Over 17 — how many runs?"
   - 3 large segmented buttons `0–5 · 6–10 · 11+`, each ≥ 56 px tall.
   - A countdown chip "locks when 17.1 is bowled".
   - Below: "Your picks" history (✓ +10 / ~ +3 / ✗ 0 / void) and the leaderboard top 10 with your rank pinned.
5. **Chat tab:**
   - The message list plus a composer pinned above the keyboard.
   - Blocked messages show inline in `--wicket` ("Not sent — breaks chat rules").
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
- **The wordmark:** "KRIKBUZZ" in Big Shoulders 800 with a small seam-stitch mark (two curved dashed lines, like a ball seam) placed beside it. Also used as the favicon/PWA icon (seam on `--night`).
- **Team crests:** a monogram shield SVG generated from the team code + tint. Same template for all 4 fictional teams.
- **Empty states:** a single-line SVG illustration in `--line` + `--chalk-muted`, e.g. stumps for "No balls yet", a ball seam for "No chat yet". One per state, consistent stroke width 1.5.
- **Wicket moment:** the stumps icon briefly tilts (see Motion).

---

## 6. Motion that whispers (Motion library)
| Moment | Motion | Duration |
|---|---|---|
| Score number change | vertical digit roll on the changed digits only | 220 ms, ease-out |
| New ball in feed | slide down 8 px + fade from 0 | 180 ms |
| New pip in over strip | scale 0.6 → 1 | 160 ms |
| Boundary | the pip gets one amber ring pulse | 400 ms, once |
| Wicket | the score row gets one red underline sweep; the stumps icon tilts 8° and back | 500 ms, once |
| Prediction lock | the buttons desaturate with a lock icon cross-fade | 200 ms |
| Tab change | cross-fade 120 ms, no sliding pages | |

Rules:
- `prefers-reduced-motion: reduce` → every one of these becomes an instant change. The wicket/boundary still announce via the aria-live region.
- No scroll-triggered fade-ups, no parallax, no infinite pulsing (the LIVE dot may "breathe" at most every 2 s, and is static under reduced motion).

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
  - real meta tags: title, description, theme-color `#0B1220`, OG image (a static PNG of the wordmark + over strip)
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
- [ ] Is the over strip visible on every live view?
- [ ] Are only the 3 signal colours used, each for its job?
- [ ] Are there no Inter/Roboto, emoji, gradients or glass?
- [ ] Is the mobile screen composed on purpose (thumb zone, sticky score), not shrunk?
- [ ] Does every data view have loading, empty, error and offline states?
- [ ] Does keyboard-only use reach every action, with focus always visible?
- [ ] Does reduced motion work?
- [ ] Lighthouse mobile scores recorded in `docs/QUALITY.md` (real numbers only).
