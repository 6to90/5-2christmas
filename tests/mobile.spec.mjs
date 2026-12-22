import { test, expect } from '@playwright/test'
import { decodeFrame } from '../src/frames.ts'
import { bryant, onBryantIce } from '../src/park.ts'
import { places } from '../src/world.ts'
import { launch } from './fixture.mjs'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })

const sizes = [[360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [844, 390], [740, 360]]
const rinkIndex = places.findIndex(p => p.name === '브라이언트 파크 스케이트장')
test('joystick, look-drag, buttons, multi-touch and stuck-touch recovery on phones and tablets (portrait and landscape)', async ({ browser }, info) => {
  test.setTimeout(900000)
  const { origin, stop } = await launch(3172)
  const report = []
  try {
    for (const [w, h] of sizes) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      let me = null
      page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
        if (typeof payload === 'string' || new URL(ws.url()).pathname !== '/live') return
        const id = window_id
        const poses = decodeFrame(payload).poses
        me = poses.find(p => p.id === window_id) ?? me
      }))
      var window_id = 0
      await page.goto(origin)
      await page.locator('[name=name]').fill('모바일' + w)
      await page.getByRole('button', { name: /마을 입장/ }).click()
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
      window_id = await page.evaluate(() => window.__input.self)
      await expect.poll(() => me, { timeout: 15000 }).not.toBeNull()
      await page.waitForTimeout(1200)
      // Layout: controls visible, inside the viewport, not overlapping each other, no horizontal scroll.
      const boxes = {}
      for (const [key, sel] of [['stick', '.stick'], ['jump', '.jump'], ['boost', '.boost'], ['view', '.view-toggle']]) {
        const b = await page.locator(sel).boundingBox()
        expect(b, key + ' visible at ' + w + 'x' + h).not.toBeNull()
        expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width).toBeLessThanOrEqual(w + 1); expect(b.y + b.height).toBeLessThanOrEqual(h + 1)
        expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44) // touch target size
        boxes[key] = b
      }
      const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      for (const [a, b] of [['jump', 'boost'], ['jump', 'view'], ['boost', 'view'], ['stick', 'jump'], ['stick', 'boost'], ['stick', 'view']]) expect(overlap(boxes[a], boxes[b]), `${a} overlaps ${b} at ${w}x${h}`).toBe(false)
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
      const touch = (type, id, x, y) => page.evaluate(([type, id, x, y]) => {
        const c = document.querySelector('#game canvas')
        c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }))
      }, [type, id, x, y])
      const sx = Math.round(w * .2), sy = Math.round(h * .72)
      // Joystick forward: the player really moves; release: joystick resets and the player stops.
      const before = { x: me.x, z: me.z }
      await touch('pointerdown', 1, sx, sy)
      await touch('pointermove', 1, sx, sy - 70)
      expect(await page.evaluate(() => window.__input.joyY)).toBeGreaterThan(.8)
      await expect(page.locator('.stick')).toHaveAttribute('data-active', '')
      await page.waitForTimeout(1500)
      const moved = Math.hypot(me.x - before.x, me.z - before.z)
      expect(moved, 'joystick moved the avatar at ' + w + 'x' + h).toBeGreaterThan(3)
      // Multi-touch: a second finger on the right drags the camera while the stick stays held.
      const yaw0 = await page.evaluate(() => window.__input.yaw)
      await touch('pointerdown', 2, Math.round(w * .75), Math.round(h * .4))
      for (let i = 1; i <= 8; i++) await touch('pointermove', 2, Math.round(w * .75) + i * 12, Math.round(h * .4))
      await page.waitForTimeout(400)
      const t = await page.evaluate(() => ({ yaw: window.__input.yaw, joyY: window.__input.joyY }))
      expect(Math.abs(t.yaw - yaw0), 'camera rotated').toBeGreaterThan(.05)
      expect(t.joyY, 'stick still held').toBeGreaterThan(.5)
      await touch('pointerup', 2, Math.round(w * .75) + 96, Math.round(h * .4))
      // Boost button: hold sets run, release clears it (also on cancel).
      await page.locator('.boost').dispatchEvent('pointerdown')
      expect(await page.evaluate(() => window.__input.boost)).toBe(true)
      await page.locator('.boost').dispatchEvent('pointerup')
      expect(await page.evaluate(() => window.__input.boost)).toBe(false)
      await page.locator('.boost').dispatchEvent('pointerdown')
      await page.locator('.boost').dispatchEvent('pointercancel')
      expect(await page.evaluate(() => window.__input.boost)).toBe(false)
      // Cancelled touch (system gesture) must not leave the stick stuck.
      await touch('pointercancel', 1, sx, sy - 70)
      expect(await page.evaluate(() => [window.__input.joyX, window.__input.joyY])).toEqual([0, 0])
      await expect(page.locator('.stick')).not.toHaveAttribute('data-active', '')
      await page.waitForTimeout(900)
      const stopped = { x: me.x, z: me.z }
      await page.waitForTimeout(800)
      expect(Math.hypot(me.x - stopped.x, me.z - stopped.z), 'avatar stops after cancel').toBeLessThan(.6)
      // Tab hidden / rotation releases a held stick too.
      await touch('pointerdown', 3, sx, sy); await touch('pointermove', 3, sx + 60, sy)
      expect(await page.evaluate(() => window.__input.joyX)).toBeGreaterThan(.5)
      await page.evaluate(() => dispatchEvent(new Event('orientationchange')))
      expect(await page.evaluate(() => [window.__input.joyX, window.__input.joyY])).toEqual([0, 0])
      await page.screenshot({ path: `.private/qa/mobile-${w}x${h}.png` })
      expect(errors).toEqual([])
      report.push({ w, h, moved: +moved.toFixed(1) })
      await ctx.close()
    }
    console.log('MOBILE', JSON.stringify(report))
  } finally { await stop() }
})

test('touch skating: joystick carries the player through the gate onto the Bryant Park ice; boost becomes accelerate', async ({ browser }) => {
  test.setTimeout(300000)
  const { origin, stop } = await launch(3171)
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    let me = null, selfId = 0
    page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string' || new URL(ws.url()).pathname !== '/live') return
      me = decodeFrame(payload).poses.find(p => p.id === selfId) ?? me
    }))
    await page.goto(origin)
    await page.locator('[name=name]').fill('스케이터')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
    selfId = await page.evaluate(() => window.__input.self)
    await expect.poll(() => me, { timeout: 15000 }).not.toBeNull()
    await page.getByRole('button', { name: '지도' }).click()
    await page.locator('dialog').getByRole('button', { name: /브라이언트 파크 스케이트장/ }).click()
    await expect.poll(() => me && Math.hypot(me.x - bryant.x, me.z - (bryant.z - bryant.d / 2 - 5)) < 3, { timeout: 15000 }).toBe(true)
    await page.waitForTimeout(1500)
    await page.evaluate(() => { window.__input.yaw = Math.PI }) // camera looking south, into the rink
    const c = (type, x, y) => page.evaluate(([type, x, y]) => document.querySelector('#game canvas').dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), [type, x, y])
    await c('pointerdown', 70, 620)
    await c('pointermove', 70, 540)
    await expect.poll(() => me?.state, { timeout: 40000 }).toBe('skate')
    expect(onBryantIce(me.x, me.z)).toBe(true)
    await expect(page.locator('.boost')).toHaveAccessibleName('가속')
    await page.waitForTimeout(2000)
    await page.screenshot({ path: '.private/qa/skating-mobile.png' })
    await c('pointerup', 70, 540)
    await page.waitForTimeout(500)
    expect(onBryantIce(me.x, me.z)).toBe(true)
    await ctx.close()
  } finally { await stop() }
})
