# Phase 10 — Bonus: PWA offline scorecard, wicket push notifications, voice Ask (+30)
Do them in this order. Each must work **on the live link** to count. Stop after each sub-part for a push.

## 10.1 PWA + offline scorecard
- Use `vite-plugin-pwa` (injectManifest mode, so the service worker is ours and explainable) and a manifest:
  - name, short_name, `theme_color #0B1220`, `background_color #0B1220`
  - `display: standalone`
  - the icons from Phase 07, including maskable
- **Service worker caching:**
  - precache the app shell
  - `GET /api/matches/demo/state` → network-first with a 3 s timeout, falling back to the cache
  - never cache `/api/auth/*`, POSTs or `/ws`
- **The offline UI:**
  - When offline, show the last known scorecard (from the SW cache or the `localStorage` snapshot) with "Offline — last updated 21:14:05" (a real timestamp).
  - Interactive actions (predict/chat/ask) are disabled with an explanation.
  - On reconnect, sync automatically via the socket replay and show "Back live — caught up N balls".
- An install prompt button (`beforeinstallprompt`) placed quietly in the profile/menu, not a pop-up.
- **The test:** Playwright with `context.setOffline(true)` after load → the scorecard is still visible with the timestamp.
- Commit: `feat(pwa): installable app with offline last-known scorecard`

## 10.2 Wicket push notifications (Web Push)
- **Server:**
  - the `web-push` library with VAPID keys from env
  - `GET /api/push/public-key`
  - `POST /api/push/subscribe` (requireAuth, Zod-validate the subscription)
  - `DELETE /api/push/subscribe`
  - store in `PushSubscription` (unique endpoint)
- **The sender:**
  - on a ball with a wicket (leader only), send to all subscriptions with a payload like `{ title:"WICKET — Mehta c ... 54/3", body:"Over 6.3 · tap to watch", url:"/match/demo" }`
  - TTL 60 s, `urgency: high`
  - delete subscriptions on 404/410
  - throttle the concurrency (p-limit 20)
- **The SW:** `push` → `showNotification`; `notificationclick` → focus or open the URL.
- **The UI:**
  - a "Wicket alerts" toggle in the Live tab header/profile
  - ask permission **only on click**
  - show the state (on/off/blocked by browser)
  - explain the iOS requirement (installed PWA, iOS 16.4+) in the help text
- **The test:** unit-test the sender (mock web-push **in the test only**: called once per subscription, prunes 410). Do a manual live check on Android Chrome or a desktop browser, and record it in `docs/QUALITY.md`.
- Commit: `feat(push): web push wicket alerts with subscription management`

## 10.3 Voice Ask the match
- Use the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) with the `en-IN` language (and a `hi-IN` toggle).
- The mic button in the Ask input:
  - press → listening state with an accessible live label → the interim transcript shown → final → submit to the same `/ask` endpoint
- An optional "Read answer aloud" toggle using `speechSynthesis` (off by default).
- **Fallback:**
  - if unsupported (e.g. Firefox), hide the mic and show nothing broken
  - if permission is denied, show an inline message
- Respect reduced motion for the listening animation.
- Commit: `feat(ask): voice questions with speech recognition and optional read-aloud`

## Wrap up
- Explain: the service worker lifecycle, the caching strategy and why auth/POST aren't cached; the VAPID/push flow; the speech API limits.
- Security: the push endpoint privacy and subscription ownership; voice transcripts are never stored.
- 5 walkthrough Q&As.

Stop: "✅ Phase 10 complete — ab push kar do".
