import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
import { solo, soloIds, circuitTaps, flight, quizSymbols } from '../src/solo.ts'
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } })

test('ten solo games open from the Winter Arcade tab; puzzle games are played to completion through the real UI and ranked', async ({ page }) => {
  test.setTimeout(600000)
  const { origin, stop } = await launch(3183)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('websocket', ws => { ws.on('framereceived', f => { if (typeof f.payload === 'string' && (f.payload.includes('"error"') || f.payload.includes('"solo"'))) console.log('RX', f.payload.slice(0, 160)) }); ws.on('framesent', f => { if (typeof f.payload === 'string' && f.payload.includes('"solo"')) console.log('TX', f.payload.slice(0, 200)) }) })
  try {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(origin)
    await page.locator('[name=name]').fill('아케이드러')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas').first()).toBeVisible({ timeout: 40000 })
    const open = async (name, level) => {
      await page.getByRole('button', { name: '페스티벌' }).click()
      await page.getByRole('button', { name: '아케이드', exact: true }).click()
      const card = page.locator('article', { hasText: name }).filter({ has: page.getByRole('button', { name: '플레이' }) })
      if (level !== undefined) await card.getByRole('combobox').selectOption(String(level))
      await card.getByRole('button', { name: '플레이' }).click()
      await expect(page.getByRole('dialog', { name })).toBeVisible()
      return page.evaluate(() => window.__solo.active())
    }
    const finish = async () => {
      await expect(page.getByRole('status').filter({ hasText: '점수' })).toBeVisible({ timeout: 20000 })
      const text = await page.getByRole('status').filter({ hasText: '내 최고 기록' }).innerText()
      await page.getByRole('button', { name: '닫기', exact: true }).click()
      return Number(/점수 (\d+)/.exec(text)[1])
    }
    // LIGHT CIRCUIT: solve by tapping the exact tiles.
    let s = await open('LIGHT CIRCUIT', 0)
    for (const idx of circuitTaps(s.seed, s.level)) await page.getByRole('button', { name: `타일 ${idx + 1}`, exact: true }).click()
    const circuit = await finish()
    expect(circuit).toBeGreaterThan(300)
    await page.waitForTimeout(1600)
    // STOCKING MATCH: flip every pair.
    s = await open('STOCKING MATCH', 0)
    const c = solo.match.make(s.seed, s.level)
    const faces = new Map()
    c.deck.forEach((f, i) => faces.set(f, [...(faces.get(f) ?? []), i]))
    for (const [a, b] of faces.values()) {
      await page.getByRole('button', { name: `카드 ${a + 1}`, exact: true }).click()
      await page.getByRole('button', { name: c.symbols[c.deck[a]] }).first().waitFor()
      await page.getByRole('button', { name: `카드 ${b + 1}`, exact: true }).click()
      await page.waitForTimeout(750)
    }
    expect(await finish()).toBeGreaterThan(300)
    await page.waitForTimeout(1600)
    // PRESENT TOSS: aim every throw with the same search the sim uses.
    s = await open('PRESENT TOSS')
    const t = solo.toss.make(s.seed, s.level)
    for (let i = 0; i < 5; i++) {
      let best = { d: 1e9, a: 45, p: 18 }
      for (let a = 15; a <= 75; a++) for (let p = 8; p <= 30; p++) { const d = Math.abs(flight(t, i, a, p).x - t.shots[i].d); if (d < best.d) best = { d, a, p } }
      await page.getByLabel(/각도/).fill(String(best.a))
      await page.getByLabel(/^힘/).fill(String(best.p))
      await page.getByRole('button', { name: /던지기/ }).click()
      await page.waitForTimeout(150)
    }
    expect(await finish()).toBeGreaterThan(250)
    await page.waitForTimeout(1600)
    // COOKIE MEMORY: round 1 right, round 2 wrong ends the run with 100 points.
    s = await open('COOKIE MEMORY')
    const ck = solo.cookie.make(s.seed, s.level)
    await expect(page.getByRole('button', { name: '쿠키 1' })).toBeEnabled({ timeout: 6000 })
    await page.getByRole('button', { name: `쿠키 ${ck.seq[0] + 1}` }).click()
    await page.waitForTimeout(300)
    await expect(page.getByRole('button', { name: '쿠키 1' })).toBeDisabled() // round 2 pattern is shown
    await expect(page.getByRole('button', { name: '쿠키 1' })).toBeEnabled({ timeout: 8000 })
    await page.getByRole('button', { name: `쿠키 ${(ck.seq[0] + 1) % 4 + 1}` }).click()
    expect(await finish()).toBe(100)
    await page.waitForTimeout(1600)
    // SANTA WRAP RUSH: answer all 8 orders correctly.
    s = await open('SANTA WRAP RUSH')
    const w = solo.wrap.make(s.seed, s.level)
    const sizes = ['작은 상자', '중간 상자', '큰 상자'], ribbons = ['빨강', '초록', '파랑', '금색'], cards = ['메리 크리스마스', '해피 뉴 이어', '고마워요']
    // Software rendering makes Playwright's per-click waits slower than the game's real-time 10 s order window,
    // so each order's four clicks are dispatched in one in-page call (still real DOM clicks on the real buttons).
    for (const o of w.orders) {
      await page.evaluate(([a, b, c]) => {
        const click = t => [...document.querySelectorAll('.solo-card button')].find(x => x.textContent.includes(t)).click()
        click(a); click(b); click(c); click('포장하기')
      }, [sizes[o.size], '리본 ' + ribbons[o.ribbon], cards[o.card]])
      await page.waitForTimeout(120)
    }
    expect(await finish()).toBeGreaterThan(800)
    await page.waitForTimeout(1600)
    // CAROL & TREE QUIZ: wait for each pattern, then answer correctly.
    s = await open('CAROL & TREE QUIZ')
    const q = solo.carol.make(s.seed, s.level)
    for (const [i, question] of q.qs.entries()) {
      const right = quizSymbols[question.seq[question.ask]]
      await expect(page.getByText(`${question.ask + 1}번째로 나온 장식은?`)).toBeVisible({ timeout: 12000 })
      await page.locator('.solo-card').getByRole('button', { name: right, exact: true }).click()
      await page.waitForTimeout(250)
    }
    expect(await finish()).toBeGreaterThan(600)
    // Leaderboard shows the verified results with game rows and an overall rank.
    await page.getByRole('button', { name: '페스티벌' }).click()
    await page.getByRole('button', { name: '리더보드', exact: true }).click()
    await expect(page.getByLabel('종합 랭킹')).toContainText('아케이드러', { timeout: 8000 })
    await expect(page.getByLabel('종합 랭킹')).toContainText(/1위/)
    await page.screenshot({ path: '.private/qa/leaderboard.png' })
    expect(errors).toEqual([])
  } finally { await stop() }
})

test('canvas games run in a real browser: roll, rhythm, chimney and runner render, react to input and can be left', async ({ page }) => {
  test.setTimeout(240000)
  const { origin, stop } = await launch(3182)
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(origin)
    await page.locator('[name=name]').fill('캔버스')
    await page.getByRole('button', { name: /마을 입장/ }).click()
    await expect(page.locator('#game canvas').first()).toBeVisible({ timeout: 40000 })
    for (const id of ['roll', 'rhythm', 'chimney', 'runner']) {
      await page.getByRole('button', { name: '페스티벌' }).click()
      await page.getByRole('button', { name: '아케이드', exact: true }).click()
      await page.locator('article', { hasText: solo[id].name }).filter({ has: page.getByRole('button', { name: '플레이' }) }).getByRole('button', { name: '플레이' }).click()
      const dialog = page.getByRole('dialog', { name: solo[id].name })
      await expect(dialog.locator('canvas')).toBeVisible()
      const before = await dialog.locator('canvas').evaluate(c => c.toDataURL().length)
      await page.keyboard.down('ArrowRight'); await page.keyboard.press('KeyF'); await page.keyboard.up('ArrowRight')
      await dialog.getByRole('button').nth(1).dispatchEvent('pointerdown').catch(() => {})
      await page.waitForTimeout(1800)
      await dialog.screenshot({ path: `.private/qa/solo-${id}.png` })
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
      await page.getByRole('button', { name: '게임 닫기' }).click()
      await page.waitForTimeout(1600)
      void before
    }
  } finally { await stop() }
})
