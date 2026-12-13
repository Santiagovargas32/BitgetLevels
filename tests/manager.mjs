import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { prepare } from './permission.mjs'
import sample from './bitget-2026-12-13.json' with {type:'json'}
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { periods } from '../src/calendar.ts'
import { permission } from '../src/sync.ts'
import { defaults, scope, prefsKey, marketKey } from '../src/model.ts'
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
  assert.equal(await worker.evaluate(p=>chrome.permissions.contains(p),permission),false)
  assert.ok((await a.evaluate(()=>chrome.runtime.sendMessage('refresh'))).error)
  assert.equal(await a.evaluate(()=>chrome.runtime.sendMessage({url:'https://example.invalid'})),undefined)
  // Simulate the negative choice in the native dialog in this popup only.
  await a.evaluate(()=>{ chrome.permissions.request=async()=>false })
  await a.click('#automatic')
  await a.waitForSelector('#notice:not(:empty)')
  assert.match(await a.innerText('#notice'),/denegado/)
  assert.equal(await a.isChecked('#automatic'),false)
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
  assert.deepEqual(prefs.hidden,[...defaults().hidden,own[0].id])
  assert.deepEqual(prefs.lines.filter(l=>l.kind==='manual').map(l=>l.style.color),['#ababab','#ababab'])
  assert.notEqual(prefs.lines[0].style.color,'#ababab')
  const now=Date.now()
  const cache={...scope,version:2,revision:1,calculatedAt:now,requestTime:now,values:{
    MH:{price:'11.2',period:periods(now).MH}, PDH:{price:'9.9',period:'2020-01-01'}}}
  await worker.evaluate(obj=>chrome.storage.local.set(obj),{[marketKey]:cache})
  await a.click('[data-action=chevron]')
  assert.ok(await a.isDisabled('[data-id=PDH] [data-action=copy]'))
  assert.match(await a.innerText('[data-id=PDH]'),/Caducado/)
  await a.click('[data-id=MH] [data-action=edit]')
  assert.ok(await a.locator('#price').evaluate(el=>el.readOnly && el.value==='11.2'))
  await a.click('#cancel')
  await a.click('[data-id=MH] [data-action=copy]')
  await a.waitForSelector('[aria-label="Editar MH copia"]')
  await worker.evaluate(key=>chrome.storage.local.remove(key),marketKey)
  assert.equal((await read()).lines.at(-1).price,'11.2')
  const old = {...prefs,hidden:['PDL'],groups:{manual:true,auto:false}}
  await worker.evaluate(obj=>chrome.storage.local.set(obj),{[prefsKey]:old,[marketKey]:cache})
  await a.waitForSelector('[aria-label="Mostrar Automáticas"]')
  assert.deepEqual(await read(),old)
  console.log('Sin acceso al host, rechazo simulado, caducidad y preferencias previas OK')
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

// Real extension messaging and permission removal, simulated HTTP and latency.
const root = await mkdtemp(resolve(tmpdir(),'ex-manager-'))
try {
  const { profile,options } = await prepare(root,process.env.BRAVE_PATH)
  const ctx = await chromium.launchPersistentContext(profile,{...options,offline:true})
  try {
    const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker',{timeout:10000})
    const data = key=>sw.evaluate(async key=>(await chrome.storage.local.get(key))[key],key)
    const previous = defaults(true)
    previous.hidden=['MH']
    previous.lines[2].style.color='#112233'
    await sw.evaluate(async ({sample,prefsKey,previous})=>{
      await chrome.storage.local.set({[prefsKey]:previous})
      globalThis.calls=0
      globalThis.fetch=async()=>{
        globalThis.calls++
        if(globalThis.calls>1) return new Response(null,{status:429,headers:{'Retry-After':'120'}})
        await new Promise(resolve=>{globalThis.release=resolve})
        const now = Date.now()
        const offset = (Math.floor(now/86400000)-Math.floor(sample.requestTime/86400000))*86400000
        const data = sample.data.map(([ts,...rest])=>[String(+ts+offset),...rest])
        return Response.json({code:'00000',requestTime:now,data})
      }
    },{sample,prefsKey,previous})
    const pages = await Promise.all([ctx.newPage(),ctx.newPage()])
    const [a,b]=pages
    for(const p of pages) {
      p.setDefaultTimeout(6000)
      await p.goto(sw.url().replace('worker.js','popup.html'))
      await p.waitForSelector('#refresh')
    }
    await Promise.all(pages.map(page=>page.evaluate(()=>{
      globalThis.pending = Promise.all(Array.from({length:5},()=>chrome.runtime.sendMessage('refresh')))
    })))
    await b.waitForSelector('#refresh:disabled')
    await b.click('#add')
    await b.fill('#name','Durante la descarga')
    await b.fill('#price','45678.9')
    await b.click('#save')
    await b.locator('#editor').waitFor({state:'hidden'})
    const edited = await data(prefsKey)
    assert.equal(edited.lines.at(-1).name,'Durante la descarga')
    assert.equal(await sw.evaluate(()=>globalThis.calls),1)
    await sw.evaluate(()=>globalThis.release())
    for(const page of pages) assert.ok((await page.evaluate(()=>globalThis.pending)).every(r=>r.ok))
    assert.equal(await sw.evaluate(()=>globalThis.calls),1)
    assert.deepEqual(await data(prefsKey),edited)
    assert.deepEqual(edited.hidden,['MH'])
    assert.equal(edited.lines[2].style.color,'#112233')
    const valid=await data(marketKey)
    assert.equal(Object.keys(valid.values).length,9)
    await a.click('#automatic')
    await a.waitForSelector('#automatic:checked:enabled')
    await a.click('#refresh')
    await a.waitForFunction(()=>document.querySelector('#notice').textContent.includes('429'))
    assert.deepEqual(await data(marketKey),valid)
    assert.match(await a.innerText('#freshness'),/caché/)
    assert.equal(await sw.evaluate(()=>globalThis.calls),2)
    assert.ok(await sw.evaluate(p=>chrome.permissions.remove(p),permission))
    await b.waitForSelector('#automatic:not(:checked)')
    assert.equal(await sw.evaluate(p=>chrome.permissions.contains(p),permission),false)
    assert.ok((await b.evaluate(()=>chrome.runtime.sendMessage('refresh'))).error)
    assert.deepEqual(await data(prefsKey),edited)
    assert.equal(await sw.evaluate(()=>globalThis.calls),2)
    console.log('2 pestañas, 10 mensajes → 1 GET simulado, edición en vuelo, 429 simulado, caché y revocación real OK')
  } finally { await ctx.close() }
} finally { await rm(root,{recursive:true,force:true}) }
