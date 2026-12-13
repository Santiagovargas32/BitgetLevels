import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { prefsKey, marketKey } from '../src/model.ts'
import { popup } from './popup.mjs'

const dir = resolve('dist')
const ctx = await chromium.launchPersistentContext('', {
  ...(process.env.BRAVE_PATH ? { executablePath:process.env.BRAVE_PATH } : { channel:'chromium' }),
  chromiumSandbox:true, headless:true, offline:true,
  args:['--disable-extensions-except='+dir,'--load-extension='+dir]
})
const requests = []
ctx.on('request',req=>{ if (/^https?:/.test(req.url())) requests.push(req.url()) })
try {
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker',{timeout:10000})
  const read = () => worker.evaluate(async key=>(await chrome.storage.local.get(key))[key],prefsKey)
  await worker.evaluate(async ()=>{
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true})
    await chrome.storage.session.set({[tab.id]:'47100.1'})
  })
  await popup(ctx,async ({click,until})=>{
    await until(()=>!document.querySelector('#legacy').hidden)
    assert.equal(await read(),undefined)
    await click('#import')
    await until(()=>document.querySelector('#legacy').hidden)
    assert.equal((await read()).lines.at(-1).name,'EX-TEST')
  })
  assert.deepEqual(await worker.evaluate(()=>chrome.storage.session.get()),{})
  const url = worker.url().replace('worker.js','popup.html')
  async function open() {
    const page = await ctx.newPage()
    page.setDefaultTimeout(4000)
    await page.goto(url)
    await page.waitForSelector('#add')
    assert.ok(await page.locator('#legacy').isHidden())
    return page
  }
  const a = await open(), b = await open()
  async function save(p) {
    await p.click('#save')
    await p.locator('#editor').waitFor({state:'hidden'})
  }
  await a.click('#defaults')
  await a.click('[data-key=width][data-value="3"]')
  await save(a)
  await b.click('#add')
  await b.fill('#name','B')
  await b.fill('#price','46000,1')
  await save(b)
  assert.equal((await read()).lines.at(-1).style.width,3)
  for (const p of [a,b]) await p.locator('[data-action=edit]').first().click()
  await a.fill('#name','A')
  await b.fill('#price','47000.2')
  await Promise.all([save(a),save(b)])
  const own = (await read()).lines.filter(l=>l.kind==='manual')
  assert.equal(own[0].name,'A')
  assert.equal(own[0].price,'47000.2')
  await a.click('[aria-label="Ocultar A"]')
  await b.click('[aria-label="Ocultar Manuales"]')
  await b.locator('[aria-label="Mostrar Manuales"]').click()
  await a.click('#batch')
  await a.selectOption('#target','manual')
  await a.fill('#hex','#ababab')
  await save(a)
  const prefs = await read()
  assert.deepEqual(prefs.hidden,[own[0].id])
  assert.deepEqual(prefs.lines.filter(l=>l.kind==='manual').map(l=>l.style.color),['#ababab','#ababab'])
  assert.notEqual(prefs.lines[0].style.color,'#ababab')
  await worker.evaluate(key=>chrome.storage.local.set({[key]:{version:1,revision:1,values:{MH:{price:'11.2',period:'2026-12-07'}}}}),marketKey)
  await a.click('[data-action=chevron]')
  await a.click('[data-id=MH] [data-action=edit]')
  assert.ok(await a.locator('#price').evaluate(el=>el.readOnly && el.value==='11.2'))
  await a.click('#cancel')
  await a.click('[data-id=MH] [data-action=copy]')
  await a.waitForSelector('[aria-label="Editar MH copia"]')
  await worker.evaluate(key=>chrome.storage.local.remove(key),marketKey)
  assert.equal((await read()).lines.at(-1).price,'11.2')
  await worker.evaluate(key=>chrome.storage.local.set({[key]:{version:999}}),prefsKey)
  await a.click('#recover')
  await a.click('#no')
  assert.deepEqual(await read(),{version:999})
  await a.click('#recover')
  await a.click('#yes')
  await a.waitForSelector('#add')
  assert.ok((await read()).lines.every(l=>l.kind==='auto'))
  assert.deepEqual(requests,[])
  console.log('Migración opcional, estilo inicial, edición concurrente, grupo, copia de regla, recuperación y cero solicitudes HTTP observadas OK')
} finally { await ctx.close() }
