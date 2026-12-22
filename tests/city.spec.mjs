import { WebSocket } from 'ws'
import { once } from 'node:events'
import { test, expect } from '@playwright/test'
import { launch, invites, enter } from './fixture.mjs'
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  },
})
test('뉴욕 광장과 마켓 거리, 브루클린 골목', async ({ page }, info) => {
  test.setTimeout(300000)
  const { origin, stop } = await launch(3191)
  const errors = [],
    sockets = []
  try {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push((m.location().url + ' ' + m.text()).trim().slice(0, 500))
    })
    await page.setViewportSize({ width: 1100, height: 680 })
    await page.goto(origin)
    await page.locator('[name=name]').fill('눈송이')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas')).toBeVisible({ timeout: 25000 })
    for (const [title, file] of [
      ['미드타운', 'plaza'],
      ['브라이언트 크리스마스 마켓', 'market'],
      ['브루클린', 'brooklyn'],
      ['윈터 빌리지', 'avenue'],
      ['아이스링크', 'rink'],
    ]) {
      if (file !== 'plaza') {
        await page.getByRole('button', { name: '지도' }).click()
        await page
          .locator('dialog')
          .getByRole('button', { name: new RegExp(title) })
          .click()
      }
      await expect(page.locator('.hud small')).toContainText(title)
      await page.waitForTimeout(file === 'plaza' ? 3500 : 1500)
      await page.screenshot({ path: info.outputPath(file + '.png') })
      console.log(file, errors)
      if (file === 'market') {
        await page.locator('.interact').click()
        await expect(page.locator('aside')).toContainText('친구들에게 나눠 줬어요')
      }
    }
    await page.getByRole('button', { name: '지도' }).click()
    await page
      .locator('dialog')
      .getByRole('button', { name: /미드타운/ })
      .click()
    await expect(page.locator('.hud small')).toContainText('미드타운')
    await Promise.all(
      invites.slice(1).map(async (_, i) => {
        const { cookie } = await enter(origin, i)
        const ws = new WebSocket(origin.replace('http', 'ws') + '/live', { origin, headers: { cookie } })
        sockets.push(ws)
        await once(ws, 'open')
        if (!i) ws.send(JSON.stringify({ type: 'admin', action: 'unlock', value: 'open' }))
      }),
    )
    await expect(page.locator('.hud span')).toContainText('40명')
    await page.waitForTimeout(4000)
    await page.screenshot({ path: info.outputPath('crowd.png') })
    await page.getByRole('button', { name: '지도' }).click()
    await page
      .locator('dialog')
      .getByRole('button', { name: /아이스링크/ })
      .click()
    await expect(page.locator('.hud small')).toContainText('아이스링크')
    for (const ws of sockets) ws.send(JSON.stringify({ type: 'travel', index: 12 }))
    await page.waitForTimeout(3200)
    await page.screenshot({ path: info.outputPath('rink-crowd.png') })
    await page.getByRole('button', { name: '이벤트', exact: true }).click()
    await page.locator('dialog nav').getByText('소원 트리').click()
    for (const ws of sockets) ws.send(JSON.stringify({ type: 'letter', index: 3, message: '따뜻한 겨울' }))
    await page.locator('[name=message]').fill('눈 오는 뉴욕')
    await page.getByText('트리에 걸기').click()
    await expect(page.locator('.tree button')).toHaveCount(40)
    await page.setViewportSize({ width: 360, height: 820 })
    await expect(page.locator('.tree')).toBeVisible()
    const separate = await page.locator('.tree button').evaluateAll((nodes) =>
      nodes.every((node, i) => {
        const a = node.getBoundingClientRect()
        return nodes.slice(i + 1).every((other) => {
          const b = other.getBoundingClientRect()
          return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        })
      }),
    )
    expect(separate).toBe(true)
    await page.locator('.tree button').last().click()
    await expect(page.getByText('따뜻한 겨울', { exact: true })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    for (const ws of sockets) ws.terminate()
    await stop()
  }
})
