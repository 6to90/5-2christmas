import { test, expect } from '@playwright/test'
import { decodeFrame } from '../src/frames.ts'
import { invites, launch } from './fixture.mjs'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })

test('staff land on the control panel at login; ESP labels show through walls; flight works; players get none of it', async ({ browser }) => {
  test.setTimeout(300000)
  const { origin, stop } = await launch(3169)
  try {
    const poses = new Map()
    const open = async (name, staff) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
      page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
        if (typeof payload === 'string' || new URL(ws.url()).pathname !== '/live') return
        for (const p of decodeFrame(payload).poses) poses.set(p.id, p)
      }))
      await page.goto(origin)
      if (staff) { await page.getByLabel('입장 방식').selectOption('staff'); await page.locator('[name=code]').fill(invites[0]) }
      await page.locator('[name=name]').fill(name)
      await page.getByRole('button', { name: /마을 입장/ }).click()
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 40000 })
      return page
    }
    const admin = await open('관리자A', true)
    const student = await open('학생B', false)
    // The panel opens by itself for staff only.
    await expect(admin.getByRole('region', { name: '관리자 도구' })).toBeVisible({ timeout: 20000 })
    await expect(student.getByRole('region', { name: '관리자 도구' })).toHaveCount(0)
    await expect(admin.getByLabel(/ESP/)).toBeVisible(); await expect(admin.getByLabel(/비행/)).toBeVisible()
    await expect(admin.getByLabel(/에임봇/)).toBeVisible(); await expect(admin.getByRole('button', { name: /순간이동|옆으로 이동/ })).toBeVisible()
    await admin.screenshot({ path: '.private/qa/admin-panel.png' })
    // ESP: labels with name, distance and state appear for the other player once switched on.
    await admin.getByLabel(/ESP/).check()
    await admin.getByRole('button', { name: '닫기' }).click()
    await expect(admin.getByText(/학생B · \d+m ·/)).toBeVisible({ timeout: 15000 })
    await admin.screenshot({ path: '.private/qa/admin-esp.png' })
    await expect(student.getByText(/관리자A · \d+m ·/)).toHaveCount(0)
    // Flight: reopen the panel, enable, close, hold Space.
    await admin.getByRole('button', { name: '설정' }).waitFor()
    await admin.getByRole('button', { name: '이벤트' }).waitFor()
    await student.keyboard.press('h')
    await expect(student.getByRole('region', { name: '관리자 도구' })).toHaveCount(0)
    await admin.keyboard.press('h')
    await expect(admin.getByRole('region', { name: '관리자 도구' })).toBeVisible()
    await admin.keyboard.press('h')
    await expect(admin.getByRole('region', { name: '관리자 도구' })).not.toBeVisible()
    await admin.keyboard.press('h')
    await expect(admin.getByRole('region', { name: '관리자 도구' })).toBeVisible()
    await admin.getByLabel(/비행/).check()
    await admin.getByRole('button', { name: '닫기' }).click()
    const id = await admin.evaluate(() => window.__input.self)
    await admin.keyboard.down('Space')
    await expect.poll(() => poses.get(id)?.y, { timeout: 20000 }).toBeGreaterThan(5)
    await admin.keyboard.up('Space')
    await admin.screenshot({ path: '.private/qa/admin-fly.png' })
  } finally { await stop() }
})
