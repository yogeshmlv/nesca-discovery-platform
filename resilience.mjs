import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const root=process.env.BASE_URL||'http://127.0.0.1:3000'
  let release
  const gate=new Promise(resolve=>release=resolve)
  let count=0
  await page.route('**/api/feed*',async route=>{
    count++
    if(count===1){await gate;return route.abort()}
    if(count===2)return route.fulfill({status:429,json:{error:'Request limit reached.'}})
    if(count===3)return route.fulfill({json:{warnings:['YouTube unavailable'],sources:['DEV','YouTube'],items:[]}})
    return route.fulfill({json:{warnings:[],items:[],sources:['DEV','YouTube']}})
  })
  await page.goto(root+'/pulse')
  await page.locator('.loading').waitFor()
  assert.equal(await page.locator('.shimmer').first().evaluate(el=>getComputedStyle(el).animationName),'none')
  release()
  await page.getByText(/Couldn’t connect/).waitFor()
  const retry=page.getByRole('button',{name:'Retry',exact:true})
  await retry.click()
  await page.getByText('Request limit reached.').waitFor()
  await retry.click()
  await page.getByText('YouTube unavailable').waitFor()
  await retry.click()
  await page.locator('.notice').waitFor({state:'hidden'})
  await page.locator('.nohits button').click()
  await page.getByText('Enter a search to get started.').waitFor()
  await page.context().setOffline(true)
  await page.getByText('#React').click()
  await page.getByText('You’re offline').waitFor()
  await page.context().setOffline(false)
  await page.locator('.nohits').waitFor()
  assert.equal(count,5)
  await page.route('**/api/nearby*',route=>route.fulfill({json:{items:[],radius:5000}}))
  await page.goto(root+'/nearby')
  await page.getByLabel('Location',{exact:true}).fill('Bengaluru')
  await page.locator('.option').first().click()
  const wider=page.waitForRequest(req=>req.url().includes('&r=25'))
  await page.getByText('Search within 25 km').click()
  await wider
  assert.deepEqual(errors,[])
  console.log('Passed reduced motion, failed request, rate limit, partial retry, empty feed, offline recovery and wider radius')
}finally{await browser.close()}
