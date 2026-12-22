import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
import { decodeFrame } from '../src/frames.ts'
import { TRAIN_STOP } from '../src/world.ts'

test.use({
  viewport: { width: 1100, height: 680 },
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  },
})
test('5번가, 타임스 스퀘어, 익스프레스 승차와 좌석 전환', async ({ page }, info) => {
  test.setTimeout(180000)
  const { origin, stop } = await launch(3199)
  const errors = []
  let frame
  try {
    page.on('pageerror', error => errors.push(error.message))
    page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string' && new URL(socket.url()).pathname === '/live') frame = decodeFrame(payload)
    }))
    const capture = async id => {
      await page.waitForTimeout(1100)
      await page.screenshot({ path: info.outputPath(id + '.png') })
    }
    await page.goto(origin)
    await page.locator('[name=name]').fill('기차여행')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas')).toBeVisible({ timeout: 25000 })
    await expect.poll(() => frame?.poses?.length > 0, { timeout: 25000 }).toBe(true)
    for (const [name, id] of [['5번가', 'fifth'], ['타임스 스퀘어', 'times'], ['익스프레스 역', 'station']]) {
      await page.getByRole('button', { name: '지도' }).click()
      await page.locator('dialog').getByRole('button', { name: new RegExp(name) }).click()
      await expect(page.locator('.hud small')).toContainText(name)
      await capture(id)
    }
    await expect.poll(() => frame?.train >= 15 && frame.train <= TRAIN_STOP, { timeout: 42000 }).toBe(true)
    await page.screenshot({ path: info.outputPath('express.png') })
    await page.keyboard.press('e')
    const action = page.locator('.interact')
    await expect(action).toContainText('일어나기', { timeout: 45000 })
    expect(frame.poses[0].state).toEqual('ride')
    await capture('seat')
    await page.keyboard.press('e')
    await expect(action).toContainText('앉기')
    expect(frame.poses[0].state).toEqual('aisle')
    await capture('aisle')
    await page.keyboard.press('e')
    await expect(action).toContainText('일어나기')
    expect(errors).toEqual([])
  } finally {
    await stop()
  }
})
