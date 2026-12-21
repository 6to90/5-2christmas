import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })
test('map travel to Central Park, Christmas Café and Winter Arcade renders and shows the right area', async ({ page }) => {
  test.setTimeout(240000)
  const { origin, stop } = await launch(3188)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  try {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(origin)
    await page.locator('[name=name]').fill('탐험가')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
    await page.waitForTimeout(2500)
    for (const [name, id] of [['센트럴 파크', 'park'], ['크리스마스 카페', 'cafe'], ['윈터 아케이드', 'arcade']]) {
      await page.getByRole('button', { name: '지도' }).click()
      await page.locator('dialog').getByRole('button', { name: new RegExp(name) }).click()
      await expect(page.locator('.hud small')).toContainText(name, { timeout: 15000 })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `.private/qa/place-${id}.png` })
      await page.waitForTimeout(900)
    }
    expect(errors).toEqual([])
  } finally { await stop() }
})
