import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { launch } from './fixture.mjs'
// Local measurement only (software WebGL); numbers are relative, not device FPS.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'] } })
const sizes = [[360, 740], [390, 844], [430, 932], [768, 1024], [1280, 800], [1920, 1080]]
test('viewport screenshots and measurements', async ({ browser }) => {
  test.setTimeout(400000)
  const { origin, stop, child } = await launch(3190)
  const out = []
  const cpu = () => Number(execFileSync('ps', ['-o', 'cputime=,rss=', '-p', String(child.pid)]).toString().trim().split(/\s+/)[1])
  try {
    for (const [w, h] of sizes) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: w < 800 })
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      const t0 = Date.now()
      await page.goto(origin)
      await page.locator('[name=name]').fill('측정' + w)
      await page.getByRole('button', { name: /마을 입장/ }).click()
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
      const load = Date.now() - t0
      await page.waitForTimeout(3000)
      const m = await page.evaluate(() => new Promise(r => {
        const d = []; let l = performance.now(), s = l
        const f = n => { d.push(n - l); l = n; n - s < 5000 ? requestAnimationFrame(f) : r({
          fps: +(d.length / ((n - s) / 1000)).toFixed(1), avg: +(d.reduce((a, b) => a + b) / d.length).toFixed(1),
          p95: +d.sort((a, b) => a - b)[Math.floor(d.length * .95)].toFixed(1), heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) }) }
        requestAnimationFrame(f)
      }))
      await page.screenshot({ path: `.private/qa/third-${w}.png` })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      if (w === 1280) {
        await page.keyboard.press('v'); await page.waitForTimeout(1200)
        await page.screenshot({ path: '.private/qa/first-1280.png' })
        await page.keyboard.press('v')
      }
      out.push({ w, h, loadMs: load, ...m, overflow, serverRssKB: cpu(), errors })
      await page.close()
    }
    writeFileSync('.private/qa/perf.json', JSON.stringify(out, null, 1))
    console.log(JSON.stringify(out))
  } finally { await stop() }
})
