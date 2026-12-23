import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ['--enable-unsafe-swiftshader'] } })

test('when WebSocket cannot be used, HTTPS fallback renders world and receives movements', async ({ browser }) => {
  test.setTimeout(90000)
  const { origin, stop } = await launch(3197)
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  try {
    const page = await context.newPage()
    // Simulate an unavailable WebSocket transport without altering server policy.
    await page.routeWebSocket('**/live?ticket=*', socket => socket.close({ code: 1000 }))
    const snapshots = []
    page.on('response', async r => {
      if (r.url() === origin + '/live/poll' && r.ok()) {
        const value = await r.json().catch(() => null)
        if (value?.frame) snapshots.push(decodeFrame(Buffer.from(value.frame, 'base64')))
      }
    })
    await page.goto(origin)
    await page.locator('[name=name]').fill('HTTPS 테스트')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect.poll(() => snapshots.length, { timeout: 45000 }).toBeGreaterThan(2)
    await expect(page.locator('#game canvas')).toBeVisible({ timeout: 25000 })
    await expect(page.getByText('연결이 끊겼어요 · 재연결 중…')).toHaveCount(0)
    const initial = snapshots.at(-1).poses[0]
    await page.keyboard.down('w')
    await page.waitForTimeout(1250)
    await page.keyboard.up('w')
    await expect.poll(() => {
      const p = snapshots.at(-1).poses[0]
      return Math.hypot(p.x - initial.x, p.z - initial.z)
    }).toBeGreaterThan(0.5)
  } finally {
    await context.close()
    await stop()
  }
})
