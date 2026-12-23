# Class launch QA · 2026-12-24

## Release changes
- Midtown plaza: 30 → 38 m radius (about 60% more area), wide pedestrian approaches, fewer props, 48 functional food counters remain outside the square. Two edge buildings were relocated. The letter board and all eight writing desks stay available.
- Up to 40 deterministic clear spawn slots, with at least 9.01 m spacing for the first 26. A blocked assigned slot falls back to a clear distributed slot on join, plaza return and player reset.
- Class letter credits all three developers. H toggles the control panel for authorized staff only; Settings is also available on touch devices.
- Touch-capable/convertible Chromebooks support touch controls without disabling physical keyboard/mouse. Low-resource devices start in low graphics mode.
- Per-account ticket limits plus a shared-network ceiling protect a whole class on the same network. Existing class-launch database generation remains unchanged across redeploys.

## Evidence
- Production build and TypeScript passed.
- Core full Node suite: 43/43 passed, including 40 concurrent WS players, 26 HTTP players, 26 mixed WS/HTTP players moving to the archive, shared-IP ticket refresh, 26 synchronized train seats, access control and logout/DB persistence.
- 90-second isolated HTTP soak: 26 clients, 6 reconnects, 12,164 requests, minimum 405 frames/client, local HTTP request p95 29 ms. The 40-player test observed local peer update p95 of 107 ms. These are local server measurements, not school Wi-Fi or GPU FPS.
- Additional device and administrator shortcut unit tests passed. Browser E2E specs updated for current login and H shortcut and added developer letter reader layout checks. Browser E2E was not rerun in this environment because the local Chromium binary is unavailable.

## At school before class rollout
1. On a Chromebook and a second student device, open the production URL on school Wi-Fi. Verify each can join and see the other moving; if graphics are slow, select economy graphics.
2. Check touchscreen/keyboard movement, H for an admin, map navigation and the archive game/return on both, before the entire class joins.
3. Confirm the external submission display and class admission policy with the event organizer; no actual student content is used for QA.
4. If some P2P archive game connections fail on school Wi-Fi, use available local/solo modes and keep the main world running; school-network WebRTC and real GPU performance are not established by server tests.
5. Do not register dummy users or clear production data. Use a separate temporary test database for further load testing.

## Late evening vehicle, racing and fireworks update
- Permanent rental points for cars, motorcycles and bicycles; active rentals are capped at one per user, removed on dismount/disconnect, with symmetric rotated-vehicle collision checks and a clear pull-away search. All three vehicle types independently supported 40 rentals at one point in tests.
- Galaxy Racing circuit: 206 m marked track, start/finish, two-lap local practice with ordered checkpoints, map and festival menu access. Official race scoring remains server-controlled.
- Plaza fireworks use the shared server minute, rotate five messages and colors, and last 7.5 seconds. A single particle batch and text sprite avoid extra server traffic. Render vehicle kind in five instanced draws; polling keeps only the current vehicle snapshot.
- Final production build and all 52 Node tests passed. Isolated 26-rider HTTPS test: all 26 mounted, moved and released their vehicles; local request p95 76 ms, max response 5,958 bytes. Isolated 26-player 120-second soak: 16,429 requests, six reconnects, at least 550 frames per client, local request p95 17 ms. School Wi-Fi and physical Chromebook/mobile/PC GPU frame rate still require on-site verification.

## Midnight check (isolated test environment)
- Re-fetched the exact deployed release; production homepage and both session endpoints returned HTTP 200. The 52/52 suite passed: 26 HTTPS clients for 120 seconds (15,625 requests, 6 reconnects, p95 46 ms local), 26/26 vehicle movements and releases (p95 105 ms local), 40 WS and mixed transport tests.
- A real headless Chromium 158 + SwiftShader software WebGL2 browser was obtained in a temporary test-only directory, with 25 synthetic network peers and one browser. This is not an actual Chromebook/mobile GPU. Original economy rendering was extremely slow and returning from archive fullscreen timed out in this CPU-only test. Reduced economy pixel density, clamped existing world-space distance batches (without culling local-coordinate train/indoor parts), reduced distant optional effects, and scoped fullscreen to the game section rather than the document.
- Revised local browser: PC 1280×800, 26 visible roster, 6.72m keyboard movement, developer letter and actual SECTION fullscreen + pointer return passed. Chromebook-shaped 1366×768 touch viewport, 26 roster, 6.53m movement, letter passed. Mobile 390×844 touchscreen had 26 roster, 5.64m actual touchscreen movement and paper-width checks at 360/390/430/768/844 landscape; a separate forced HTTPS session displayed the 26 roster and letter, but movement on that session was not established. CPU software-rendered FPS was only about 2–4, so this is not evidence of real school hardware smoothness. Actual two-device school Wi-Fi/GPU trial before admitting the full class is still required. No production accounts or student submissions were used.
- Revised code build passed; all 53/53 Node tests passed, including 26 HTTPS clients over 120 seconds (16,267 requests, 6 reconnects, min 543 frames/client, p95 24 ms local) and 26/26 vehicle riders moved/released (p95 91 ms local). The new standalone archive fullscreen regression also passed in actual Chromium (1/1). Native GPU performance and school network remain unverified.
