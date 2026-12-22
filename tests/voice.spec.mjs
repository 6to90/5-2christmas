import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
// Real WebRTC between two independent Chromium contexts using Chromium's fake microphone (a synthetic tone).
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } })
test('two browsers connect WebRTC, exchange audio, no duplicate peers, and drop on mic off', async ({ browser }) => {
  test.setTimeout(240000)
  const { origin, stop } = await launch(3191)
  try {
    const ctxs = [await browser.newContext(), await browser.newContext()]
    for (const c of ctxs) await c.grantPermissions(['microphone'], { origin })
    const pages = []
    for (const [i, c] of ctxs.entries()) {
      const page = await c.newPage()
      await page.goto(origin)
      await page.locator('[name=name]').fill('음성' + i)
      await page.getByRole('button', { name: /마을 입장/ }).click()
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
      pages.push(page)
    }
    for (const page of pages) {
      await page.getByRole('button', { name: '페스티벌' }).click()
      await page.getByRole('button', { name: '친구', exact: true }).click()
      await page.getByRole('button', { name: '🎤 마이크 켜기' }).click()
      await expect(page.getByText('음성 채팅 켜짐')).toBeVisible()
    }
    const connected = page => page.evaluate(() => Object.values(window.__voice.states()))
    for (const page of pages) await expect.poll(() => connected(page), { timeout: 45000 }).toEqual(['connected'])
    // Real media: inbound audio bytes must grow on both sides.
    for (const page of pages) {
      const bytes = () => page.evaluate(async () => {
        const [peer] = [...window.__voice.peers.values()]
        let n = 0
        for (const r of (await peer.pc.getStats()).values()) if (r.type === 'inbound-rtp' && r.kind === 'audio') n += r.bytesReceived
        return n
      })
      const first = await bytes()
      await expect.poll(bytes, { timeout: 15000 }).toBeGreaterThan(first + 500)
      expect(await page.evaluate(() => window.__voice.peers.size)).toBe(1) // no duplicate tracks/connections
    }
    // Disable: the other side drops the peer.
    await pages[0].getByRole('button', { name: '🎤 마이크 끄기' }).click()
    await expect.poll(() => pages[1].evaluate(() => window.__voice.peers.size), { timeout: 20000 }).toBe(0)
  } finally { await stop() }
})
