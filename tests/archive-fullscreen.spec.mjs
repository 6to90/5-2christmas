import { test, expect } from '@playwright/test'
import { launch } from './fixture.mjs'

test.use({launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--enable-unsafe-swiftshader',...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?['--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist','--no-zygote']:[])]}})

test('archive fullscreen keeps the real return button reachable and restores the village',async({browser})=>{
  test.setTimeout(240000)
  const {origin,stop}=await launch(3214)
  const context=await browser.newContext({viewport:{width:1280,height:800}})
  try{
    await context.addInitScript(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4});Object.defineProperty(navigator,'deviceMemory',{get:()=>4})})
    const page=await context.newPage()
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')||/^(about:|blob:|data:)/.test(r.request().url())?r.continue():r.abort())
    await page.goto(origin)
    await page.locator('[name=name]').fill('전체화면검수')
    await page.getByRole('button',{name:/마을 입장/}).click()
    await expect(page.locator('#game canvas')).toBeVisible({timeout:60000})
    await page.getByRole('button',{name:'페스티벌',exact:true}).click()
    await page.getByRole('button',{name:'게임 아카이브 열기'}).click()
    const archive=page.getByRole('dialog',{name:'게임 아카이브'})
    await archive.getByRole('button',{name:'주술 대난투 플레이'}).click()
    await expect(page.locator('iframe[title="주술 대난투"]')).toBeVisible({timeout:60000})
    await archive.getByRole('button',{name:'전체 화면',exact:true}).click()
    const root=await page.evaluate(()=>document.fullscreenElement?.tagName??null)
    // Native fullscreen is optional; the viewport-sized game section always
    // keeps the controls outside the iframe and above it.
    expect([null,'SECTION']).toContain(root)
    const back=archive.getByRole('button',{name:'마을로 돌아가기'})
    const box=await back.boundingBox();expect(box).not.toBeNull()
    const point={x:box.x+box.width/2,y:box.y+box.height/2}
    expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.textContent?.trim(),point)).toBe('마을로 돌아가기')
    await page.mouse.click(point.x,point.y)
    await expect(archive).not.toBeVisible({timeout:45000})
    await expect(page.getByRole('button',{name:'지도',exact:true})).toBeVisible()
  }finally{await context.close();await stop()}
})
