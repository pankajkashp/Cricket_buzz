# Requirement tracker
Tick an item only when it **works on the live link**. Update it after every phase.

## Contract (graders' automated tests)
- [ ] `GET /api/health` → `{ "status": "ok" }` exactly
- [ ] `POST /api/auth/signup` → `{token, user}`
- [ ] `POST /api/auth/login` → `{token, user}`
- [ ] Bearer auth on protected routes
- [ ] `GET /api/matches` → includes `demo`
- [ ] `GET /api/matches/demo/balls?since=<seq>` → `{balls}` ascending, `seq > since`
- [ ] WS `/ws?matchId=demo&since=<seq>` → `type:"ball"`, integer increasing `seq`
- [ ] `POST /api/matches/demo/predictions {innings, over, bucket}`
- [ ] `GET /api/matches/demo/leaderboard`
- [ ] `POST /api/matches/demo/chat {text}` (422 abuse, 429 rate limit)
- [ ] `POST /api/matches/demo/ask {question}` → `{answer}`
- [ ] `POST /api/matches/demo/simulate` — admin 200, fan 403, anon 401

## Mandatory
- [ ] **M1** signup/login, argon2id, JWT, roles enforced on the server, no self-admin
- [ ] **M2** every delivery stored with seq; runs/wkts/overs (legal only)/RR correct; demo ball ≤ every 3 s, loops forever
- [ ] **M3** 50 clients < 1 s (measured live); reconnect replay in order with no gaps or dupes
- [ ] **M4** predictions: locked at the over start, one per over (DB unique), 10/3/0 scoring, live leaderboard
- [ ] **M5** realtime chat, 5/10 s sliding window → 429, AI moderation → 422, rejected never broadcast
- [ ] **M6a** one AI commentary line per ball, async, from ball data only, never blocks
- [ ] **M6b** Ask answers from stored data, never invents numbers, refuses the unanswerable
- [ ] **M7** responsive mobile UI; loading/empty/error states; keyboard + screen reader basics

## Good to have
- [x] **G1** 2 instances + Redis pub/sub + one ball per turn (database lock, no leader) + gap recovery (measured locally, the free host runs one instance)
- [x] **G2** innings summary with exactly 3 grounded highlights

## Bonus
- [x] PWA installable + offline last-known scorecard
- [x] Wicket push notifications (real push received in desktop Chrome)
- [x] Voice Ask the match

## Engineering (15 pts)
- [x] Unit tests (engine, scoring, limiter, validators)
- [x] Integration tests (auth, predictions, chat, WS replay)
- [ ] Contract test against the live URL
- [x] Load test results in QUALITY.md (real numbers)
- [ ] CI green
- [ ] README + ARCHITECTURE + API + DATABASE + DEPLOYMENT + DECISIONS
- [ ] Meaningful commits per phase
- [ ] DESIGN.md §10 checklist passed; Lighthouse recorded

## Walkthrough prep
- [ ] Can explain reconnect/replay with file names
- [ ] Can explain AI grounding with file names
- [ ] Can answer "100k fans" with measured numbers
- [ ] Studied WALKTHROUGH.md and did the quiz
