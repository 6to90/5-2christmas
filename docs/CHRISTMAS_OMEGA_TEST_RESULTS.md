# Test results (local, 2026-12-21). Nothing committed, pushed or deployed.
Commands: `npm run typecheck` · `npm run build` · `npm test` · `npm run test:e2e` · `node tests/load-measure.mjs`
## Final state (after the last code change)
- PASS typecheck, build.
- PASS `npm test` 68/68 (node:test): original 26 + chat, voice, arena sim (9), arena live WebSocket (3), tournament, solo games (11), leaderboard (3), solo live WebSocket, firebase-auth token verification, places/café sit, skate physics + 3 skate live tests (inertia/fence/gates, Skate Dash ranking, 26 skaters).
- PASS `npm run test:e2e` 16/16 Playwright specs on the final code except two that were fixed afterwards and re-run alone (avenue, city: both PASS in the isolated re-run): arena x3, avenue, camera, city, express, game, mobile x2, places, qa-perf, solo x2, voice, voice8.
  - avenue.spec changed on purpose: the Winter Village rink is now a skating surface, so skaters end `idle` after gliding (assertion widened to idle|skate, then waits for idle). city.spec regex made specific because the new place name also contains "브라이언트".
- Load (26 WebSocket clients, 8 in a match, 25 s, local): 0 disconnects, server CPU avg 4.3% / max 18%, RSS 148→151 MB, frame gap p50 104 / p95 106 / p99 108 ms, 16.1 KB/s per client. Automated clients, not real devices.
## Evidence by area
- Voice: PASS 2-browser and 8-browser real WebRTC (fake mic tone): full 7-peer mesh each, no duplicate peers, server-managed one-speaker floor (only the holder's mic track enabled), per-user mute, RTT/jitter/loss stats surfaced. NOT TESTED: real voice quality, different networks/NAT, mobile mic permission, packet-loss injection.
- Minigames: PASS sim + live + UI for the 3 arena games; PASS 10 solo games (sim bots, server replay verification, replay/impossible-timing rejection, 6 played end-to-end through the real UI + leaderboard, 4 canvas games opened/driven). NOT TESTED: fun/feel, full canvas-game completion in a browser, arena touch buttons, arena spectator and tournament UI in a browser (logic unit-tested).
- Map: PASS Central Park, Café (walk-in/sit/refusal), Arcade (18 portals), Bryant Park rink render + travel. Arcade and the rink were relocated after a screenshot review showed the railway loop crossing the first sites.
- Skating: PASS physics, fence, gates, boundary, 26-player sync, Skate Dash records/ranking, touch skating through the gate. NOT TESTED: skate-trail look, skating sound (audio), real GPU feel.
- Mobile/tablet joystick: PASS at 360x740, 390x844, 430x932, 768x1024, 1024x768, 844x390, 740x360 with Chromium touch emulation: layout/overlap, stick moves avatar, 2nd finger rotates camera while stick held, boost hold/cancel, pointercancel/orientation reset. NOT TESTED: real iPhone/Android/iPad hardware, iOS Safari gestures, device rotation hardware.
- Firebase: token verification unit-tested; rules NOT TESTED (no Java for the emulator, no Firebase project: addFirebase returned 403). See INFRA doc.
- Screenshots reviewed (.private/qa): leaderboard, skating-mobile, mobile-844x390, arena-*, place-*, first-1280, third-390.
