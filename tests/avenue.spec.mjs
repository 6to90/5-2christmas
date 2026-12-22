import { test, expect } from '@playwright/test'
import { launch, invites } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--disable-background-timer-throttling'],
  },
})
// Keep all 26 cookie jars and native WebSockets independent. No WebGL in this network test.
test('26 Chromium sessions walk through the market gate onto the ice', async ({ browser }) => {
  test.setTimeout(120000)
  const { origin, stop } = await launch(3193)
  const pages = [],
    observers = []
  try {
    for (let i = 0; i < 26; i++) {
      const page = await browser.newPage()
      pages.push(page)
      const state = { poses: [], frames: 0 }
      observers.push(state)
      page.on('websocket', (ws) =>
        ws.on('framereceived', ({ payload }) => {
          if (typeof payload === 'string') return
          state.poses = decodeFrame(payload).poses
          state.frames++
        }),
      )
      await page.goto(origin + '/session')
      const ok = await page.evaluate(
        async ({ i, code }) => {
          const res = await fetch('/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Guest' + i, code }),
          })
          if (!res.ok) return false
          window.socket = new WebSocket(location.origin.replace('http', 'ws') + '/live')
          return new Promise((resolve) => {
            window.socket.onopen = () => resolve(true)
            window.socket.onerror = () => resolve(false)
          })
        },
        { i, code: invites[i] },
      )
      expect(ok).toBe(true)
    }
    await expect.poll(() => observers.every((s) => s.poses.length === 26)).toBe(true)
    await Promise.all(
      pages.map((p) => p.evaluate(() => window.socket.send(JSON.stringify({ type: 'travel', index: 11 })))),
    )
    await expect.poll(() => observers.every((s) => s.poses.every((p) => p.z >= 164))).toBe(true)
    const initial = observers[0].poses
    for (const p of initial)
      for (const other of initial)
        if (p !== other) expect(Math.hypot(p.x - other.x, p.z - other.z)).toBeGreaterThan(2)
    await Promise.all(
      pages.map((p) =>
        p.evaluate(() => {
          const send = (z) => window.socket.send(JSON.stringify({ type: 'input', x: 0, z, run: false, jump: false }))
          const timer = setInterval(() => send(1), 66)
          setTimeout(() => {
            clearInterval(timer)
            send(0)
          }, 8500)
        }),
      ),
    )
    await expect
      .poll(
        () =>
          observers.every(
            // The rink is a skating surface now: after the walk-in the skaters glide to a stop (idle) near the rink's far end.
            (s) => s.poses.length === 26 && s.poses.every((p) => p.z > 211 && p.z < 262 && ['idle', 'skate'].includes(p.state)),
          ),
        { timeout: 20000 },
      )
      .toBe(true)
    await expect
      .poll(() => observers.every((s) => s.poses.every((p) => p.state === 'idle')), { timeout: 30000 })
      .toBe(true) // friction brings every skater to rest
    console.log('26 native WebSockets on rink, minimum frames', Math.min(...observers.map((s) => s.frames)))
  } finally {
    await Promise.allSettled(pages.map((p) => p.close()))
    await stop()
  }
})
