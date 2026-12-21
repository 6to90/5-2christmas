import { test, expect } from '@playwright/test'
import { enter, launch } from './fixture.mjs'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } })
test('8 browsers: full voice mesh, no duplicate peers, server-managed one-speaker floor, per-user mute', async ({ browser }) => {
  test.setTimeout(420000)
  const { origin, stop } = await launch(3186)
  try {
    const pages = []
    for (let i = 0; i < 8; i++) {
      const { cookie } = await enter(origin, i)
      const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } })
      await ctx.grantPermissions(['microphone'], { origin })
      const [name, value] = cookie.split('=')
      await ctx.addCookies([{ name, value, url: origin }])
      const page = await ctx.newPage()
      await page.goto(origin)
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 60000 })
      pages.push(page)
    }
    // Near-voice is proximity based (30 m): gather everyone at one landmark first.
    for (const page of pages) {
      await page.getByRole('button', { name: '지도' }).click()
      await page.locator('dialog').getByRole('button', { name: /얼음 호수/ }).click()
      await page.waitForTimeout(300)
    }
    for (const page of pages) {
      await page.getByRole('button', { name: '페스티벌' }).click()
      await page.getByRole('button', { name: '친구', exact: true }).click()
      await page.getByRole('button', { name: '🎤 마이크 켜기' }).click()
    }
    const states = page => page.evaluate(() => Object.values(window.__voice.states()))
    for (const page of pages) await expect.poll(async () => (await states(page)).filter(s => s === 'connected').length, { timeout: 120000 }).toBe(7)
    for (const page of pages) expect(await page.evaluate(() => window.__voice.peers.size)).toBe(7)
    const inbound = page => page.evaluate(async () => {
      let n = 0
      for (const peer of window.__voice.peers.values()) for (const r of (await peer.pc.getStats()).values()) if (r.type === 'inbound-rtp' && r.kind === 'audio') n += r.bytesReceived
      return n
    })
    const first = await inbound(pages[3])
    await expect.poll(() => inbound(pages[3]), { timeout: 20000 }).toBeGreaterThan(first + 2000)
    // Diagnostics surface RTT/jitter/loss.
    await expect.poll(() => pages[3].evaluate(() => window.__voice.quality.size), { timeout: 15000 }).toBeGreaterThan(0)
    // One speaker: staff switches mode; only the floor holder's mic is live.
    await pages[0].getByRole('button', { name: '한 명씩 말하기로 전환' }).click()
    await expect(pages[1].getByText('발언자 없음')).toBeVisible({ timeout: 10000 })
    await pages[1].getByRole('button', { name: '발언권 요청' }).click()
    await expect(pages[2].getByText('말하는 중')).toBeVisible({ timeout: 10000 })
    await expect(pages[2].getByRole('button', { name: '발언권 요청' })).toBeDisabled()
    const live = page => page.evaluate(() => window.__voice.stream.getAudioTracks()[0].enabled)
    expect(await live(pages[1])).toBe(true)
    expect(await live(pages[2])).toBe(false)
    await pages[1].getByRole('button', { name: '발언 마치기' }).click()
    await expect(pages[2].getByText('발언자 없음')).toBeVisible({ timeout: 10000 })
    await pages[0].getByRole('button', { name: '자유 대화로 전환' }).click()
    await expect(pages[3].getByText('한 명씩 말하기')).toHaveCount(0, { timeout: 10000 })
    // Per-user mute silences exactly that peer's audio element.
    await pages[3].getByRole('button', { name: '음소거', exact: true }).first().click()
    await expect.poll(() => pages[3].evaluate(() => [...window.__voice.peers.values()].filter(p => p.audio.volume === 0).length), { timeout: 5000 }).toBe(1)
  } finally { await stop() }
})
