# Performance (local, 2026-12-21)
Command: `npm run build && npx playwright test tests/qa-perf.spec.mjs` → raw data `.private/qa/perf.json`, screenshots `.private/qa/*.png`.
Environment: headless Chromium with SwiftShader (SOFTWARE WebGL, no GPU), local production server, 1 player.
FPS below is software-rendered and is NOT a device FPS; use only for relative comparison. Real-GPU FPS: NOT TESTED.

| viewport | load ms | fps (sw) | avg frame ms | p95 ms | JS heap MB | h-overflow |
|---|---|---|---|---|---|---|
| 360x740 | 1331 | 3.9 | 254.7 | 550 | 46.3 | no |
| 390x844 | 1262 | 4.8 | 207.5 | 250.1 | 56.0 | no |
| 430x932 | 1095 | 5.2 | 192.0 | 216.8 | 46.7 | no |
| 768x1024 | 4152 | 3.9 | 257.6 | 400 | 60.1 | no |
| 1280x800 | 1174 | 3.7 | 267.5 | 300 | 68.1 | no |
| 1920x1080 | 1176 | 2.8 | 358.8 | 433.3 | 58.5 | no |

Server RSS 30–58 MB (ps, 1 client). Server CPU under 26 clients, WebSocket latency, long-run memory growth, voice RTT/jitter: NOT TESTED.
Screenshots reviewed: third-390, first-1280 (render OK, HUD readable, no overflow).

## Update (final local run)
Server, 26 clients + 8-player Snowball Mayhem, 25 s: CPU avg 4.3% / max 18%, RSS 148→151 MB, frame gap p50 104 / p95 106 / p99 108 ms, 16.1 KB/s per client (before interest-based arena broadcast: 33.1 KB/s). Raw: .private/qa/load.json.
Client FPS above is still software-rendered (SwiftShader) and not a device number. Real-GPU FPS, memory growth over hours, and Railway CPU/RAM/network: NOT TESTED / NOT AVAILABLE (no Railway CLI/login).
Skating adds no extra network traffic (pose state only). Skate trails are capped at 320 instances.
