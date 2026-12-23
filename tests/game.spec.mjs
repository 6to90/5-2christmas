import { decodeFrame } from '../src/frames.ts'
import { test, expect } from '@playwright/test'
import { launch, invites } from './fixture.mjs'
test.use({
  actionTimeout: 20000,
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  },
})
test('입장, 화면 크기, 두 접속자, 이벤트와 새로고침', async ({ browser }, info) => {
  test.setTimeout(330000)
  const { origin, stop } = await launch(3187)
  const errors = [],
    pages = []
  try {
    for (let i = 0; i < 2; i++) {
      const page = await browser.newPage({ hasTouch: !!i, viewport: { width: i ? 390 : 1280, height: 820 } })
      pages.push(page)
      const states = new Set()
      page.on('websocket', (socket) =>
        socket.on('framereceived', ({ payload }) => {
          if (new URL(socket.url()).pathname !== '/live') return
          if (typeof payload === 'string') return
          const pose = decodeFrame(payload).poses?.find((p) => p.id === i + 1)
          if (pose) states.add(pose.state)
        }),
      )
      page.on('pageerror', (e) => errors.push(e.stack || e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push((m.location().url + ' ' + m.text()).trim().slice(0, 250))
      })
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
      })
      await page.goto(origin)
      await expect(page.getByRole('button', { name: /마을 입장/ })).toBeEnabled()
      if (!i)
        for (const width of [360, 390, 430, 768, 1024, 1440, 1920, 1280]) {
          await page.setViewportSize({ width, height: 820 })
          expect(
            await page.evaluate(
              () =>
                document.querySelector('form').getBoundingClientRect().right <= innerWidth &&
                document.querySelector('.gate').scrollWidth <= innerWidth,
            ),
          ).toBe(true)
          await page.waitForTimeout(150)
          await page.screenshot({ path: info.outputPath('gate-' + width + '.png') })
        }
      if (!i) {
        await page.getByLabel('입장 방식').selectOption('staff')
        await page.locator('[name=code]').fill(invites[0])
      }
      await page.locator('[name=name]').fill('눈꽃' + i)
      await page.getByRole('button', { name: /마을 입장/ }).click()
      await expect(page.locator('#game canvas')).toBeVisible({ timeout: 25000 })
      await expect(page.getByText('연결 중…')).toHaveCount(0)
      const fps = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const start = performance.now()
            let frames = 0
            function step(t) {
              frames++
              if (t - start >= 2300) resolve(Math.round((frames * 1000) / (t - start)))
              else requestAnimationFrame(step)
            }
            requestAnimationFrame(step)
          }),
      )
      console.log('startup requestAnimationFrame/s', i, fps)
      for (const width of i ? [360, 430, 390] : [768, 1024, 1440, 1920, 1280]) {
        await page.setViewportSize({ width, height: 820 })
        expect(
          await page.evaluate(() => {
            const rect = (s) => document.querySelector(s).getBoundingClientRect()
            return (
              rect('.hud div').right <= rect('.hud nav').left &&
              rect('.hud nav').right <= innerWidth &&
              rect('.actions').left >= 0 &&
              rect('.actions').right <= innerWidth
            )
          }),
        ).toBe(true)
      }
      await page.screenshot({ path: info.outputPath('world-' + i + '.png') })
      if (i) {
        await page.locator('.jump').tap()
        await expect.poll(() => states.has('jump')).toBe(true)
        await page.getByRole('button', { name: '이벤트', exact: true }).tap()
      } else {
        await page.keyboard.down('w')
        await expect.poll(() => states.has('walk')).toBe(true)
        await page.keyboard.up('w')
        await page.getByRole('button', { name: '이벤트', exact: true }).click()
      }
      console.log('joined', i)
    }
    const [a, b] = pages
    await expect(a.getByText(/2명/)).toBeVisible()
    await a.locator('[name=title]').fill('눈싸움')
    await a.locator('[name=story]').fill('첫눈이 내렸다')
    await a.getByText('타임캡슐 저장').click()
    await expect(a.getByText('첫눈이 내렸다')).toBeVisible()
    await a.getByRole('button', { name: '닫기' }).click()
    await a.getByRole('button', { name: '페스티벌' }).click()
    await a.getByRole('button', { name: '관리', exact: true }).click()
    await a.getByRole('button', { name: '투표 열기' }).click()
    await expect(a.getByRole('button', { name: '투표 마감' })).toBeEnabled()
    await a.getByRole('button', { name: '닫기' }).click()
    await a.getByRole('button', { name: '이벤트', exact: true }).click()
    await a.getByRole('button', { name: '어워즈', exact: true }).click()
    for (let i = 0; i < 8; i++) {
      await a.locator('select').first().selectOption('2')
      await a.getByText('투표하기').first().click()
      await expect(a.locator('select')).toHaveCount(7 - i)
    }
    await a.locator('dialog nav').getByText('소원 트리').click()
    await a.getByRole('button', { name: '⭐' }).click()
    await a.locator('[name=message]').fill('메리 크리스마스')
    await a.getByText('트리에 걸기').click()
    await expect(a.locator('.tree button')).toHaveCount(1)
    console.log('letter stored')
    await expect(b.getByText('첫눈이 내렸다')).toBeVisible()
    await b.locator('dialog nav').getByText('소원 트리').tap()
    await b.locator('.tree button').tap()
    await expect(b.getByText(/아직 봉인된 편지/)).toBeVisible()
    await expect(b.getByText('메리 크리스마스')).toHaveCount(0)
    await a.getByRole('button', { name: '닫기' }).click()
    await a.getByRole('button', { name: '페스티벌' }).click()
    await a.getByRole('button', { name: '관리', exact: true }).click()
    a.once('dialog', d => d.accept())
    await a.getByRole('button', { name: '편지 공개', exact: true }).click()
    await expect(b.getByText('메리 크리스마스')).toBeVisible()
    await b.screenshot({ path: info.outputPath('letter.png') })
    await a.getByRole('button', { name: '닫기' }).click()
    await a.getByRole('button', { name: '이벤트', exact: true }).click()
    await a.locator('dialog nav').getByText('소원 트리').click()
    await a.locator('[name=message]').fill('메리 크리스마스, 은하수반!')
    await a.getByText('트리에 걸기').click()
    await expect(b.getByText('메리 크리스마스, 은하수반!', { exact: true })).toBeVisible()
    await expect(a.locator('.tree button')).toHaveText('⭐')
    await b.getByRole('button', { name: '트리로 돌아가기' }).tap()
    await a.getByRole('combobox', { name: /받는 사람/ }).selectOption('2')
    await expect(a.locator('[name=message]')).toHaveValue('')
    await a.getByRole('button', { name: '파랑' }).click()
    await a.locator('[name=message]').fill('눈꽃1에게만 보내는 편지')
    await a.getByRole('button', { name: '임시 저장' }).click()
    await expect(a.locator('option[value="2"]')).toContainText('임시 저장')
    await expect(b.getByRole('button', { name: /편지 열기/ })).toHaveCount(0)
    await a.getByRole('button', { name: '개인 편지 보내기' }).click()
    await b.getByRole('button', { name: /눈꽃0의 편지 열기/ }).tap()
    await expect(b.getByText('눈꽃1에게만 보내는 편지')).toBeVisible()
    await expect(a.locator('.tree button')).toHaveText('⭐')
    await a.locator('dialog nav').getByText('결과').click()
    await expect(a.getByText(/눈꽃1 · .+표/)).toHaveCount(0)
    await a.locator('dialog nav').getByText('엔딩').click()
    await expect(a.getByText('Merry Christmas!!!')).toBeVisible()
    await a.reload()
    await expect(a.getByText(/2명/)).toBeVisible({ timeout: 15000 })
    await a.getByRole('button', { name: '지도' }).click()
    await a.getByRole('button', { name: /차량 대여소/ }).click()
    await expect(a.locator('.hud small')).toHaveText('차량 대여소')
    await a.getByRole('button', { name: /자동차 탑승/ }).click()
    await expect(a.getByRole('button', { name: /차량 하차/ })).toBeVisible()
    await a.keyboard.down('w')
    await a.waitForTimeout(550)
    await a.keyboard.up('w')
    await a.getByRole('button', { name: /차량 복구/ }).click()
    await expect(a.getByRole('button', { name: /차량 하차/ })).toHaveCount(0)
    await a.getByRole('button', { name: '지도' }).click()
    await a.getByRole('button', { name: /산타 작업실/ }).click()
    await expect(a.getByText('선물 포장', { exact: false }).first()).toBeVisible()
    await a.waitForTimeout(1200)
    await a.screenshot({ path: info.outputPath('workshop.png') })
    await a.getByRole('button', { name: '지도' }).click()
    await a.getByRole('button', { name: /얼음 호수/ }).click()
    await expect(a.locator('.hud small')).toHaveText('얼음 호수')
    await a.locator('.interact').click()
    const download = a.waitForEvent('download')
    await a.getByText('사진 저장').click()
    const file = await download
    expect(file.suggestedFilename()).toBe('christmas-2026.png')
    await file.saveAs(info.outputPath('lake.png'))
    await a.getByText('촬영 모드 끝내기').click()
    await a.getByRole('button', { name: '설정', exact: true }).click()
    await a.getByRole('button', { name: /효과음/ }).click()
    await expect(a.getByText('효과음 · 켜짐')).toBeVisible()
    await a.getByRole('slider', { name: /카메라 거리/ }).fill('11')
    const quality = a.getByRole('button', { name: /그래픽/ })
    const before = await quality.textContent()
    await quality.click()
    await expect(quality).not.toHaveText(before)
    expect(errors).toEqual([])
  } finally {
    console.log('browser errors', errors.slice(0, 6))
    await stop()
    await Promise.allSettled(pages.map((p) => p.close()))
  }
})
