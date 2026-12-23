import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'
test.use({launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--enable-unsafe-swiftshader']}})
test('a fresh participant can open the final developer message on desktop and mobile',async({browser})=>{
  test.setTimeout(90000)
  const {origin,stop}=await launch(3207)
  try{
    const page=await browser.newPage({viewport:{width:1280,height:800}})
    await page.goto(origin)
    await page.locator('[name=name]').fill('편지검수')
    await page.getByRole('button',{name:/마을 입장/}).click()
    await expect(page.getByRole('button',{name:'지도',exact:true})).toBeVisible()
    await page.getByRole('button',{name:'지도',exact:true}).click()
    await page.getByRole('button',{name:/미드타운 광장 · 개발자의 편지 읽기/}).click()
    const dialog=page.getByRole('dialog',{name:'개발자의 편지'})
    await expect(dialog.getByRole('heading',{name:'은하수반에게'})).toBeVisible()
    await expect(dialog.getByText(/최우경, 박현준, 김예성입니다/)).toBeVisible()
    await expect(dialog.getByText('함께한 2026년, 고마웠습니다.')).toBeVisible()
    await expect(dialog.getByText('자브레자브레 쇽박',{exact:true})).toBeVisible()
    for(const width of [360,390,768,1280]){
      await page.setViewportSize({width,height:800})
      await expect(dialog).toBeVisible()
      expect(await dialog.evaluate(e=>e.getBoundingClientRect().width<=innerWidth&&e.scrollWidth<=e.clientWidth+2)).toBe(true)
    }
    await dialog.getByRole('button',{name:'마을로 돌아가기'}).click()
    await expect(dialog).not.toBeVisible()
    await page.close()
  }finally{await stop()}
})
