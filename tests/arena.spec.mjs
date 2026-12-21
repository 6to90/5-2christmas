import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })
for (const [kind, label, port] of [['mayhem', 'SNOWBALL MAYHEM', 3192], ['frost', 'FROST RUSH', 3193], ['heist', 'GIFT HEIST', 3194]]) {
  test(`${label}: lobby, ready, countdown, 3D arena and HUD in two real browsers`, async ({ browser }, info) => {
    test.setTimeout(240000)
    const { origin, stop } = await launch(port)
    try {
      const pages = []
      for (let i = 0; i < 2; i++) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
        const errors = []
        page.on('pageerror', e => errors.push(e.message))
        page.errors = errors
        await page.goto(origin)
        await page.locator('[name=name]').fill('아케이드' + i)
        await page.getByRole('button', { name: /마을 입장/ }).click()
        await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
        pages.push(page)
      }
      for (const page of pages) {
        await page.getByRole('button', { name: '페스티벌' }).click()
        await page.getByRole('button', { name: '아케이드', exact: true }).click()
        const card = page.locator('article', { hasText: label })
        await card.getByRole('button', { name: '참가하기' }).click()
        await expect(card.getByRole('button', { name: '준비 완료' })).toBeVisible()
      }
      for (const page of pages) {
        await page.locator('article', { hasText: label }).getByRole('button', { name: '준비 완료' }).click()
      }
      await page_close(pages)
      await expect(pages[0].locator('.arena-top')).toContainText(label, { timeout: 20000 })
      await expect(pages[0].locator('.arena-top')).toContainText(/\d:\d\d/, { timeout: 15000 })
      await pages[0].waitForTimeout(2500)
      await pages[0].screenshot({ path: `.private/qa/arena-${kind}.png` })
      if (kind === 'mayhem') await expect(pages[0].locator('.crosshair')).toBeVisible()
      await expect(pages[0].locator('.arena-stats')).toBeVisible()
      await pages[0].getByRole('button', { name: '경기 나가기' }).click()
      for (const p of pages) expect(p.errors).toEqual([])
    } finally { await stop() }
  })
}
// Close the panel (Esc) so the HUD is unobstructed.
async function page_close(pages) { for (const p of pages) await p.keyboard.press('Escape') }
