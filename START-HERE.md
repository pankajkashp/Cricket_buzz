# Krikbuzz Live — Claude Code kit (START HERE)

## Files mein kya hai
```
CLAUDE.md                    → repo root. Claude Code ise har session mein khud padhta hai (rules + contract)
docs/PROBLEM_STATEMENT.md    → competition ka original statement (source of truth)
docs/ORIGINAL_BRIEF.md       → aapka detailed prompt (reference)
docs/PLAN.md                 → requirements, architecture, schema, replay, AI grounding, roadmap, risks, decisions
docs/DESIGN.md               → UI design spec (10K checklist ke hisaab se)
docs/CHECKLIST.md            → requirement tracker (har phase ke baad tick karo)
prompts/00 … 12              → phase-wise prompts, isi order mein
prompts/S-apply-security-doc.md   → aapka security doc aane par
prompts/X-fix-or-review-template.md → bug fix / review / walkthrough practice ke templates
```

## Setup (sirf ek baar)
1. Ek khaali GitHub repo banao (e.g. `krikbuzz-live`), clone karo.
2. Is kit ke saare files repo root mein copy karo, jaise structure upar hai.
3. Ye commit aur push karo:

   ```
   git add . && git commit -m "docs: project plan, design spec and build prompts" && git push
   ```
4. Docker Desktop chalu rakho (local Postgres + Redis ke liye).
5. Repo folder mein `claude` chalao.
6. Apne skills add karna chahte ho to abhi add karo.

## Har phase ka flow
1. `prompts/NN-*.md` kholo aur pura content Claude Code mein paste karo.
2. Claude pehle plan batayega, phir code likhega, tests chalayega, explain karega.
3. Jab wo bole **"✅ Phase NN complete — ab push kar do"**, uske diye commit message se commit karke push karo.
4. `docs/CHECKLIST.md` mein tick karo.
5. Agla prompt paste karo.

Kuch toot jaye to `prompts/X-fix-or-review-template.md` ka template A use karo. Phase ke baad doubt ho to template B.

## Roadmap (aaj 21 Dec, deadline 27 Dec raat 11:59)
| Din | Phases |
|---|---|
| Mon 21 | 00, 01 (+ S agar security doc ready hai) |
| Tue 22 | 02, 03, **03b deploy** — raat tak live link chalu |
| Wed 23 | 04, 05 |
| Thu 24 | 06, 07 |
| Fri 25 | 08 |
| Sat 26 | 09, 10 |
| Sun 27 | 11, 12 — **6 PM code freeze**, final deploy + smoke test |

Peeche reh jao to cut order ye hai: voice → push → G2 → G1. M1–M7 kabhi drop mat karna.

## Zaroori accounts / keys
- GitHub repo
- Render, Supabase, Redis Cloud, cron-job.org, Vercel (sab free) + Groq aur Gemini ki free keys
- Groq API key (console.groq.com). Apni rate limits console mein check karo.
- VAPID keys sirf Phase 10 mein chahiye (`npx web-push generate-vapid-keys`)

Keys hamesha `.env` (local) ya Render Environment mein daalo. Chat mein kabhi mat daalo.

## Security doc
Apna security doc `docs/SECURITY.md` naam se save karo aur `prompts/S-apply-security-doc.md` chalao. Phase 01 ke baad kabhi bhi chala sakte ho. Phase 11 mein ye doc final review checklist banega.
