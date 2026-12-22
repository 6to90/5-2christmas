# Infrastructure assessment (2026-12-21) — nothing created, nothing paid, nothing deployed
## Actual CLI state (commands run locally)
- `firebase --version` → 15.30.2 installed. `firebase projects:list` → **No projects found** (no project to select; no firebase.json/.firebaserc in repo). Firebase work is **BLOCKED** until the CEO names/creates a project (Spark = no-cost) and confirms the Google account.
- `railway --version/whoami/status` → **`railway` CLI not installed**. Railway plan, credits, CPU/RAM/network usage: **NOT AVAILABLE** (BLOCKED: install CLI + `railway login` by the CEO). Do not claim current usage.
## Official facts used (verified via web search, links below)
- Firebase Spark: no-cost quota; Firestore Standard 20K writes + 50K reads/day (Enterprise edition differs); over-quota on Spark shuts that product off for the rest of the month (no surprise bill, but an outage). Auth MAU figure is ambiguous in the pages I could see — re-check the live page. https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
- Railway: Free plan/trial credits are small and services on the Free plan **sleep when idle** (a sleeping WebSocket game server breaks the event); Hobby = $5/month subscription including $5 usage (fee sometimes waived). So **$0/month on Railway is not guaranteed**; a paid plan needs CEO approval. https://docs.railway.com/pricing/plans
- Cloudflare Realtime TURN: 1,000 GB/month free (shared with SFU), then $0.05/GB; STUN free. https://developers.cloudflare.com/realtime/sfu/pricing
## Recommendation (no unnecessary migration)
- Keep SQLite on the game server for what works today (sessions, letters, votes, ornaments, arena results, audit, bans). Moving it to Firestore adds auth/rules/quota risk (20K writes/day, outage on exceed) for no user-visible gain before the event. If the CEO still wants Firebase: move only chat history and read-mostly records, keep movement/hit/race/heist state on the game server, write server-verified results only, and write+test Security Rules with the emulator (not done: no project, no emulator run).
- WebRTC signalling: currently relayed over the existing game WebSocket (~KB per connection setup, server-authorised pairs). Moving it to Firebase would add latency and Firestore writes (each offer/answer/ICE = a write) without removing the Railway connection, so it is NOT recommended. Audio never touches Firebase or Railway (P2P).
## Voice P2P vs TURN vs SFU
| | P2P mesh (now, cap 8 peers) | + TURN (Cloudflare free 1,000 GB) | SFU |
|---|---|---|---|
| 8-way stability | PASS in 8-browser local test (full mesh, no duplicate peers) | same | best |
| School/mobile NAT | may fail on symmetric NAT/UDP-blocked networks | fixes most | fixes |
| Upload per client | ~7 × 32 kbps ≈ 224 kbps worst case (Opus mono estimate, not measured) | + relay hop | 1 stream up |
| Server work | none | none on Railway (Cloudflare relays) | new infra |
| Cost | $0 | $0 under 1,000 GB (8 talkers × 32 kbps × 7 peers ≈ 0.8 MB/s ⇒ ~3 GB/h worst case relayed) | paid/complex |
Plan: keep P2P; add TURN via `GAME_ICE_SERVERS` env only after the CEO creates a free Cloudflare account (BLOCKED). SFU not needed for 26 players with proximity-limited voice.
## Railway-side savings implemented locally (measured with `node tests/load-measure.mjs`, 26 clients, 8 in a match, 25 s)
- Interest-based arena broadcast: only participants/queue/staff get 10 Hz; others 1 Hz. Per-client download 33.1 → 16.4 KB/s; frame gap p99 128 → 105.6 ms; CPU avg 4.1%. Single process; idle tick skip already existed; empty arena rooms hold no state; no keep-alive jobs added.
- NOT done: position interest-management (26 players × 10 bytes × 10 Hz ≈ 2.6 KB/s, not worth it), per-player DB query audit, memory-leak soak test.

## Firebase project creation attempt (CEO-approved, 2026-12-21)
- `firebase login:list` → logged in as the Gmail account shown by the CLI. `firebase projects:list` → none.
- `firebase projects:create christmas-multiverse-2026 --display-name "CHRISTMAS MULTIVERSE"` → step 1 (Google Cloud project) **succeeded**; step 2 (`firebase.googleapis.com ...:addFirebase`) → **HTTP 403 PERMISSION_DENIED "The caller does not have permission"** (firebase-debug.log). `projects:list` still shows no Firebase project.
- Probable cause (not verified): this Google account has not accepted the Firebase Terms of Service / has no Firebase access yet. **Minimal action needed from the CEO:** open https://console.firebase.google.com signed in with that Gmail account, accept the terms, and choose "Add project" → pick the existing Google Cloud project `christmas-multiverse-2026` (Spark, no billing). Tell me when done and I will continue (Auth + Firestore + rules deploy). Note: an empty Google Cloud project `christmas-multiverse-2026` now exists (free, no billing linked).
- No billing, Blaze, or paid resource was created. Nothing was deployed.
## Local Firebase work done without a project
- `firebase/firestore.rules` + `firebase.json` + `firebase/firestore.indexes.json` (no indexes needed): profile/chat/report/vote/letter rules (create-only deterministic vote ids, author-bound chat, locked results/rankings/festival state, staff via custom claim `role`). **NOT TESTED** — the rules emulator needs Java, which is not installed on this machine (`java -version` fails), and there is no project. Rules are NOT deployed.
- `src/firebase-auth.ts`: server-side Firebase ID-token verification with Google public certificates only (no service-account secret). **PASS** `tests/firebase-auth.test.mjs` (valid, expired, wrong audience/issuer, missing subject, unknown kid, `alg` confusion, wrong signature, malformed). Not wired into login yet (login still uses the existing session flow; wiring is part of the approved-later migration).
- WebRTC signalling stays on the game WebSocket (see recommendation above); real-time positions never go to Firestore.
- Expected Firestore use if chat/votes/letters move: 26 users; chat 20K writes/day would allow roughly 770 messages per user per day; votes 8 per user; letters few. The Spark outage-on-exceed behaviour remains the main risk (official docs above).
