import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { prepare } from './permission.mjs'
import { alarmName, permission } from '../src/sync.ts'
import { candlesURL } from '../src/client.ts'
import { day, midnight } from '../src/calendar.ts'
import { calculate } from '../src/candles.ts'
import { prefsKey, marketKey } from '../src/model.ts'
import { popup } from './popup.mjs'


const swap = process.argv.includes('--trade-swap')
const browser = process.env.BRAVE_PATH
await mkdir('.local',{recursive:true})
const root = await mkdtemp(resolve(tmpdir(),'bitget-levels-'))
let ctx, page, box, frame, setup, calls = 0
async function launch() {
  setup ??= await prepare(root,browser)
  ctx = await chromium.launchPersistentContext(setup.profile, {
    ...setup.options, viewport: { width: 1700, height: 1050 }, deviceScaleFactor: 1
  })
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker',{timeout:10000})
  assert.deepEqual(await sw.evaluate(()=>chrome.runtime.getManifest()),setup.manifest)
  assert.ok(await sw.evaluate(p=>chrome.permissions.contains(p),permission))
  await sw.evaluate(url=>{
    const original = globalThis.fetch
    globalThis.calls = 0
    globalThis.fetch = async (input,init)=>{
      if(input!==url || init.credentials!=='omit' || init.redirect!=='error') throw Error('Solicitud inesperada')
      if(globalThis.offline) throw new TypeError('offline test')
      console.log('GET',++globalThis.calls)
      const response = await original(input,init)
      if(globalThis.gate) await globalThis.gate
      return response
    }
  },candlesURL)
  sw.on('console',m=>{ if(m.text().startsWith('GET ')) console.log(m.text()) })
  page = ctx.pages()[0]
  await page.bringToFront()
  box = page.locator('iframe[title="Financial Chart"]')
  frame = box.contentFrame()
  page.setDefaultTimeout(8000)
}
const btc = 'BTCUSDT'
const eth = 'ETHUSDT'
const base = 'https://www.bitget.com/' + (swap ? 'trade-swap' : 'futures') + '/usdt/'
async function ready(symbol) {
  await page.waitForURL(base + symbol, { timeout: 20000, waitUntil: 'domcontentloaded' })
  await page.waitForFunction(({s, swap}) => {
    try {
      const api = swap ? document.querySelector('iframe[title="Financial Chart"]').contentWindow.tradingViewApi : window.tvWidget
      const c = api.activeChart()
      return c.symbolExt().name === s && c.dataReady()
    } catch { return false }
  }, {s: symbol, swap}, { timeout: 60000 }).catch(async error => {
    console.error('Sin datos del gráfico',symbol,'marcos',await box.count(), 'estado',await chart().catch(()=>null))
    throw error
  })
  await wait(1600)
}

const inventory = () => box.evaluate((frame, swap) => {
  const c = (swap ? frame.contentWindow.tradingViewApi : window.tvWidget).activeChart()
  return c.getAllShapes().map(({ id, name }) => {
    const s = c.getShapeById(id)
    const {linecolor,textcolor,linewidth,linestyle} = s.getProperties()
    return { id, name, linecolor,textcolor,linewidth,linestyle,price: s.getPoints()[0].price, label: s.getProperties().text,
      saved: s.isSavingEnabled(), editable: s.isUserEditEnabled(), selectable: s.isSelectionEnabled() }
  })
}, swap)

// Only the test reads pixels. A long solid segment identifies the stroke;
// short runs from labels, candles and dashed guides do not qualify.
async function center(rgb) {
  const rows = await frame.locator('canvas').first().evaluate((canvas, color) => {
    const { width, height } = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
    const rows = []
    for (let y = 0; y < height; y++) {
      let count = 0
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        if (pixels[i] === color[0] && pixels[i+1] === color[1] && pixels[i+2] === color[2]) count++
      }
      if (count > width * 0.4) rows.push(y)
    }
    return rows
  }, rgb)
  assert.equal(rows.length, 2, 'Se esperaban dos filas de trazo a DPR 1')
  return (rows[0] + rows[1]) / 2
}

async function drawManual() {
  assert.deepEqual(await inventory(), [])
  await frame.locator('[data-name="linetool-group-trend-line"] button').last().click()
  const item = name => frame.getByText(name, { exact: true })
  await item('Horizontal Line').waitFor()
  const menu = await frame.locator('body').innerText()
  for (const [tool, key] of [['Horizontal Line','H'],['Trend Line','T'],['Horizontal Ray','J']]) {
    assert.ok(menu.includes(tool + '\nAlt + ' + key))
  }
  await item('Horizontal Line').click()
  await box.click({ position: { x: 610, y: 200 } })
  await page.mouse.move(10, 10)
  await wait(1300)
  const [line] = await inventory()
  assert.equal(line.name, 'horizontal_line')
  // Force a change even if the dialog has already rounded its displayed value.
  const price = Number((line.price + 1).toFixed(1))
  await box.dblclick({ position: { x: 410, y: 200 } })
  await item('Coordinates').click()
  await frame.locator('input:visible').fill(String(price))
  await frame.getByRole('button', { name: 'Ok', exact: true }).click()
  await box.click({ position: { x: 345, y: 140 } })
  await page.mouse.move(10, 10)
  await wait(700)
  const [manual] = await inventory()
  assert.equal(manual.price, price)
  return manual
}

const worker = () => ctx.serviceWorkers().find(w=>w.url().endsWith('/worker.js'))
const preferences = () => worker().evaluate(async key=>(await chrome.storage.local.get(key))[key],prefsKey)
const cache = () => worker().evaluate(async key=>(await chrome.storage.local.get(key))[key],marketKey)
const feed = data => worker().evaluate(obj=>chrome.storage.local.set(obj),{[marketKey]:data})
const count = async () => calls + await worker().evaluate(()=>globalThis.calls)
const route = swap ? 'trade-swap' : 'futures'
const artifact = name => '.local/' + (browser ? 'brave-' : 'chrome-') + route + '-' + name + '.png'
const visit = symbol => page.goto(base + symbol,{waitUntil:'domcontentloaded',timeout:30000})
async function ui(action) {
  try { return await popup(ctx,action) }
  catch(error) {
    console.error('Diagnóstico',await worker().evaluate(async ()=>{
      const tabs=await chrome.tabs.query({})
      return Promise.all(tabs.map(async tab=>[tab.active,tab.id,await chrome.tabs.sendMessage(tab.id,'status',{frameId:0}).catch(e=>e.message)]))
    }))
    throw error
  }
}
const row = i => '.row:nth-child(' + i + ') '
async function eventually(check) {
  let error
  for (let i=0;i<35;i++) {
    try { return await check() } catch (e) { error = e; await wait(200) }
  }
  throw error
}
let manual
const expected = new Map()
const entry = (price,linecolor='#e82ca1',linewidth=2,linestyle=0) => ({price,linecolor,linewidth,linestyle})
async function verify() {
  const all = await inventory()
  assert.equal(all.length,expected.size + 1, JSON.stringify(all))
  assert.deepEqual(all.find(s=>s.id === manual.id),manual)
  const rules = ['PDH','PDL','MH','ML']
  for (const [id,props] of expected) {
    const group = rules.filter(key=>expected.get(key)?.price===props.price)
    const label = rules.includes(id) ? (group[0]===id ? group.join(' · ') : '') : id
    const own = all.find(s=>s.label === label && s.price === props.price)
    assert.ok(own,JSON.stringify(all))
    assert.equal(own.name,'horizontal_line')
    assert.ok(!own.saved && !own.editable && !own.selectable)
    assert.equal(own.textcolor,props.linecolor)
    for (const [k,v] of Object.entries(props)) assert.equal(own[k],v,label+' '+k)
  }
  return all
}
const check = () => eventually(verify)
const chart = (fn,arg) => box.evaluate(({contentWindow},{swap,fn,arg})=>{
  const c = (swap ? contentWindow.tradingViewApi : window.tvWidget).activeChart()
  const scale = c.getPanes()[0].getMainSourcePriceScale()
  if (fn === 'zoom') { scale.setAutoScale(false); scale.setVisiblePriceRange(arg) }
  if (fn === 'auto') scale.setAutoScale(true)
  if (fn === 'mode') scale.setMode(arg)
  if (fn === 'interval') return c.setResolution(arg)
  return {range:scale.getVisiblePriceRange(),mode:scale.getMode(),auto:scale.isAutoScale(),
    time:c.getVisibleRange(),interval:c.resolution(),ready:c.dataReady(),version:window.TradingView.version()}
},{swap,fn,arg})

async function run() {
  await launch()
  console.log(browser || 'Chrome for Testing', ctx.browser().version(), base)
  await visit(btc)
  await ready(btc)
  const info = await chart()
  console.log(info)
  manual = await drawManual()
  const price = manual.price
  const gap = Math.max(1,Math.round((info.range.to-info.range.from)/8))
  const higher = Number((price + gap).toFixed(1))
  const lower = Number((price - gap).toFixed(1))
  const blue = await center([41,98,255])
  await ui(async ({add,until})=>{
    await add('Referencia',String(price).replace('.',','))
    await until(()=>document.querySelector('.state')?.textContent === 'Sincronizada')
  })
  expected.set('Referencia',entry(price))
  const first = (await check()).find(s=>s.label === 'Referencia').id
  const pink = await center([232,44,161])
  console.log({price,blue,pink})
  assert.ok(Math.abs(blue-pink)<=1)
  await ui(async ({add,click,fill,until,read,save})=>{
    await click(row(1)+'[data-action=copy]')
    await until(()=>document.querySelectorAll('.row').length === 2)
    await add('Soporte',lower)
    expected.set('Referencia copia',entry(price))
    expected.set('Soporte',entry(lower))
    await check()
    await click(row(1)+'[data-action=edit]')
    await fill('#price','0.01')
    await click('#save')
    assert.match(await read('#error'),/positivo/)
    await click('#cancel')
    await verify()
    await click(row(1)+'[data-action=edit]')
    const tick = Number((price + 0.1).toFixed(1))
    await fill('#price',tick)
    await save()
    expected.set('Referencia',entry(tick))
    assert.equal((await check()).find(s=>s.label === 'Referencia').id,first)
    await click(row(1)+'[data-action=edit]')
    await fill('#name','Resistencia')
    await fill('#price',higher)
    await click('[data-key=stroke][data-value="2"]')
    await save()
    expected.delete('Referencia')
    expected.set('Resistencia',entry(higher,'#e82ca1',2,2))
    assert.equal((await check()).find(s=>s.label === 'Resistencia').id,first)
    await click('#batch')
    await click('[data-key=width][data-value="4"]')
    await save()
    for (const p of expected.values()) p.linewidth = 4
    await check()
    await click(row(1)+'input')
    await click(row(3)+'input')
    await click('#batch')
    await fill('#hex','#55e5cc')
    await save()
    expected.get('Resistencia').linecolor = expected.get('Soporte').linecolor = '#55e5cc'
    await check()
    await click('#clear')
    await click(row(3)+'[data-action=edit]')
    await click('[data-key=stroke][data-value="1"]')
    await click('[data-key=color][data-value="#ffc14d"]')
    await click('[data-key=width][data-value="3"]')
    await save()
    expected.set('Soporte',entry(lower,'#ffc14d',3,1))
    await check()
  })
  console.log('Tres manuales, coincidencia, nombre, precio, estilos por selección y lote OK')
  await wait(800)
  await box.screenshot({path:artifact('styles')})
  await ui(async ({click,until,screenshot})=>{
    await until(()=>document.querySelectorAll('.state.live').length === 3)
    await screenshot(artifact('popup'))
    await click(row(2)+'[data-action=eye]')
    await until(()=>document.querySelector('[data-action=off]'))
    const saved = new Map(expected)
    expected.delete('Referencia copia')
    await check()
    await click('#master')
    expected.clear()
    await check()
    await click('#master')
    for (const [k,v] of saved) if (k!=='Referencia copia') expected.set(k,v)
    await check()
    await click(row(2)+'[data-action=off]')
    expected.set('Referencia copia',saved.get('Referencia copia'))
    await check()
  })
  await strokes()
  await rapid()
  await automate()
  await sources()
  await matrix(price,gap)
  for (const symbol of [eth,btc]) {
    if (swap) await visit(symbol)
    else await page.getByText(symbol,{exact:true}).first().click()
    await ready(symbol)
    if (symbol === eth) assert.deepEqual(await inventory(),[])
    else await check()
    console.log(symbol,'OK')
  }
  await page.reload({waitUntil:'domcontentloaded',timeout:30000})
  await ready(btc)
  await check()
  await ui(async ({click,until})=>{
    await click(row(3)+'[data-action=eye]')
    await until(()=>document.querySelector('.state') && [...document.querySelectorAll('.state')].some(s=>s.textContent==='Oculta'))
  })
  const hidden = expected.get('Soporte')
  expected.delete('Soporte')
  await check()
  const persisted = await preferences()
  calls = await count()
  assert.equal(calls,5)
  await ctx.close()
  await launch()
  await visit(btc)
  await ready(btc)
  assert.deepEqual(await preferences(),persisted)
  await check()
  assert.equal(await count(),5)
  const virtual = await simulateTuesday()
  await ui(async ({click,until})=>{
    await click(row(3)+'[data-action=off]')
    expected.set('Soporte',hidden)
    await check()
    await click('#check-manual')
    await click('#delete')
    await click('#yes')
    await until(()=>!document.querySelector('.row'))
  })
  for(const name of ['Soporte','Referencia copia','Resistencia']) expected.delete(name)
  await check()
  assert.equal(await count(),5)
  await ui(async ({click})=>{await click('[aria-label="Ocultar Automáticas"]')})
  expected.clear()
  await check()
  await virtual.detach()
  console.log('Recarga, reinicio de navegador y retirada selectiva OK')
}

async function automate() {
  const snapshot = await preferences()
  await worker().evaluate(()=>{globalThis.gate=new Promise(r=>{globalThis.release=r})})
  await ui(async ({click,run,until,fill,save})=>{
    await run(()=>{for(let i=0;i<10;i++) document.querySelector('#refresh').click()})
    await until(()=>document.querySelector('#refresh').disabled)
    await click(row(1)+'[data-action=edit]')
    await fill('#name','Borrador')
    await save()
    assert.equal((await preferences()).lines.at(-3).name,'Borrador')
    await click(row(1)+'[data-action=edit]')
    await fill('#name','Resistencia')
    await worker().evaluate(()=>{globalThis.release();globalThis.gate=null})
    await until(()=>document.querySelector('#freshness').textContent.includes('9/9'))
    assert.equal(await run(()=>document.querySelector('#name').value),'Resistencia')
    await save()
    assert.equal(await count(),1)
    const actual = await cache()
    console.log('Bitget Last Price',actual)
    for (const id of ['PDH','PDL','MH','ML']) expected.set(id,entry(+actual.values[id].price,'#e82ca1',4))
    const ids = (await check()).map(s=>s.id).sort()
    for(let i=0;i<3;i++) {
      await click('#refresh')
      await until(()=>!document.querySelector('#refresh').disabled)
      assert.equal((await cache()).revision,i+2)
      assert.deepEqual((await verify()).map(s=>s.id).sort(),ids)
    }
    assert.equal(await count(),4)
    const current = await preferences()
    assert.deepEqual({...current,revision:snapshot.revision},snapshot)
    await click('#automatic')
    await until(()=>document.querySelector('#automatic').checked && !document.querySelector('#automatic').disabled)
    assert.equal(await count(),4)
    await run(()=>{setTimeout(()=>window.close(),0)})
  })
  await wait(500)
  const cdp=await ctx.browser().newBrowserCDPSession()
  assert.ok(!(await cdp.send('Target.getTargets')).targetInfos.some(t=>t.url.endsWith('/popup.html')))
  await cdp.detach()
  // Simulate missing cache and an early alarm, with the popup closed.
  await worker().evaluate(async ({marketKey,alarmName})=>{
    const alarm=await chrome.alarms.get(alarmName)
    if(!alarm || alarm.periodInMinutes) throw Error('Alarma UTC inválida')
    const cache=(await chrome.storage.local.get(marketKey))[marketKey]
    delete cache.values.MEQ
    await chrome.storage.local.set({[marketKey]:cache})
    await chrome.alarms.create(alarmName,{when:Date.now()+1200})
  },{marketKey,alarmName})
  await eventually(async()=>assert.equal((await cache()).revision,5))
  assert.equal(await count(),5)
  await check()
  await ui(async ({click,save,until,run,screenshot})=>{
    await click('[data-action=chevron]')
    await until(()=>document.querySelector('#state-MH'))
    await wait(400)
    await screenshot(artifact('market'))
    await run(()=>document.querySelector('[data-id=PDH]').scrollIntoView())
    await wait(200)
    await screenshot(artifact('rules'))
    await run(()=>window.scrollTo(0,0))
    await click('[data-id=MH] [data-action=edit]')
    await click('[data-key=color][data-value="#ad86ff"]')
    await save()
    expected.get('MH').linecolor = '#ad86ff'
    await check()
    await worker().evaluate(()=>{globalThis.offline=true})
    await click('#refresh')
    await until(()=>document.querySelector('#notice').textContent.includes('conexión'))
    await check()
    await worker().evaluate(()=>{globalThis.offline=false})
    for(const id of ['MH','PDL']) {
      await click('[data-id='+id+'] [data-action=eye]')
      await eventually(async()=>assert.ok((await preferences()).hidden.includes(id)))
      expected.delete(id)
      await check()
    }
    await click('#automatic')
    await until(()=>!document.querySelector('#automatic').checked && !document.querySelector('#automatic').disabled)
    await run(()=>{setTimeout(()=>window.close(),0)})
  })
  console.log('4 GET por botón + 1 alarma, edición en vuelo, error simulado y ojos persistentes OK')
}

async function compareDaily() {
  const rows = await box.evaluate((frame,swap)=>{
    const c = (swap ? frame.contentWindow.tradingViewApi : window.tvWidget).activeChart()
    return c.exportData({includeTime:true,includeSeries:true,includeStudies:false})
      .then(data=>data.data.slice(-20).map(row=>Array.from(row.slice(0,5))))
  },swap)
  const {values,calculatedAt} = await cache()
  const byDate = date=>rows.find(r=>r[0]===Date.parse(date)/1000)
  const monday=byDate(values.MH.period), yesterday=byDate(values.PDH.period)
  const week=rows.filter(r=>r[0]>=Date.parse(values.PWH.period)/1000 && r[0]<Date.parse(values.WO.period)/1000)
  console.log('Últimas diarias',rows.slice(-2))
  assert.equal(week.length,7)
  const prices = {PDH:yesterday[2],PDL:yesterday[3],MH:monday[2],ML:monday[3],
    MEQ:(monday[2]+monday[3])/2,DO:byDate(values.DO.period)[1],WO:byDate(values.WO.period)[1],
    PWH:Math.max(...week.map(r=>r[2])),PWL:Math.min(...week.map(r=>r[3]))}
  assert.equal(midnight(calculatedAt),midnight(Date.now()))
  for(const [id,p] of Object.entries(prices)) assert.equal(Math.round(p*100),Math.round(100*(values[id].exact??values[id].price)),id)
  await box.screenshot({path:artifact('daily')})
  console.log('9/9 comprobados en velas diarias del propio gráfico',prices)
}

async function simulateTuesday() {
  await chart('zoom',{from:45500,to:50500})
  const cdp=await ctx.newCDPSession(page)
  const now=Date.parse('2026-12-15T12:00Z')
  await cdp.send('Emulation.setVirtualTimePolicy',{policy:'advance',initialVirtualTime:now/1000,budget:3000})
  const payload={code:'00000',requestTime:now,data:[[String(midnight(now)-day),'48000','49000','47000','48000','0','0']]}
  const {result}=calculate(payload,now)
  await feed(result)
  expected.get('PDH').price=49000
  expected.get('ML').price=47000
  await check()
  await ui(async ({click,run})=>{
    await click('[data-action=chevron]')
    await click('[data-id=MH] [data-action=off]')
    expected.set('MH',entry(49000,'#ad86ff',4))
    await check()
    assert.ok((await preferences()).hidden.includes('PDL'))
    await cdp.send('Emulation.setVirtualTimePolicy',{policy:'advance',budget:3000})
    await wait(250)
    const pair = (await verify()).filter(s=>s.price===49000)
    assert.equal(pair.length,2)
    assert.equal(pair.filter(s=>s.label==='PDH · MH').length,1)
    await box.screenshot({path:artifact('tuesday')})
    await click('[data-id=MH] [data-action=eye]')
    expected.delete('MH')
    await check()
    await run(()=>{setTimeout(()=>window.close(),0)})
  })
  console.log('Martes simulado, etiqueta común e IDs independientes OK')
  return cdp
}

async function matrix(price,gap) {
  for (const resolution of ['1','3','15','60','240','1D']) {
    await chart('interval',resolution)
    await eventually(async()=>{
      const info = await chart()
      assert.equal(info.interval,resolution)
      assert.ok(info.ready)
    })
    await wait(700)
    await check()
    if(resolution==="1D") await compareDaily()
  }
  console.log('Intervalos OK')
  const before = await chart()
  const bounds = await box.boundingBox()
  async function drag(x,y,dx,dy) {
    await page.mouse.move(bounds.x+x,bounds.y+y)
    await page.mouse.down()
    await page.mouse.move(bounds.x+x+dx,bounds.y+y+dy,{steps:10})
    await page.mouse.up()
    await wait(500)
    await check()
  }
  const axis = await frame.locator('canvas').last().boundingBox()
  await drag(430,axis.y-bounds.y+axis.height/2,130,0)
  const x = await chart()
  assert.notEqual(x.time.to-x.time.from,before.time.to-before.time.from)
  await drag(bounds.width-36,130,0,85)
  assert.notDeepEqual((await chart()).range,x.range)
  await drag(380,140,20,25)
  await chart('auto')
  await wait(400)
  assert.ok((await chart()).auto)
  for (const mode of [1,0]) {
    await chart('mode',mode)
    await wait(500)
    assert.equal((await chart()).mode,mode)
    await check()
  }
  await chart('zoom',{from:price+2*gap,to:price+4*gap})
  await ui(async ({until})=>until(()=>[...document.querySelectorAll('.state')].filter(s=>s.textContent==='Fuera de rango').length===3))
  await chart('zoom',{from:price-2*gap,to:price+2*gap})
  await wait(800)
  await check()
  for (const [width,height] of [[1550,950],[1700,1050]]) {
    await page.setViewportSize({width,height})
    await wait(500)
    await check()
  }
  // Bitget's expand control is immediately to the right of TradingView.
  const expand = async prefix => {
    const dropdown = page.locator('.bit-dropdown-trigger').getByText('TradingView',{exact:true}).locator('..')
    const svg = page.locator('svg:visible:has(path[d^="' + prefix + '"])')
    await svg.scrollIntoViewIfNeeded()
    const menu = await dropdown.boundingBox(), icon = await svg.boundingBox()
    assert.ok(Math.abs(menu.y-icon.y)<10 && Math.abs(menu.x+menu.width-icon.x)<20)
    await svg.click()
    await page.mouse.move(10,10)
    await wait(800)
    await check()
  }
  await expand('M10.004 11.996')
  assert.ok((await box.boundingBox()).height > bounds.height)
  await expand('M16 6.001')
  assert.equal((await box.boundingBox()).height,bounds.height)
  await box.evaluate(el=>el.requestFullscreen())
  await wait(600)
  assert.ok(await box.evaluate(el=>document.fullscreenElement === el))
  await check()
  await page.evaluate(()=>document.exitFullscreen())
  await wait(500)
  await check()
  await chart('auto')
  console.log('Zoom X/Y, arrastre, autoescala, log, rango, tamaño y pantalla completa OK')
}

try { await run() } finally {
  console.log('GET públicos de esta ejecución',await count().catch(()=>calls))
  await ctx?.close()
  await rm(root,{recursive:true,force:true})
}

async function strokes() {
  // Count full-colour rows and contiguous runs away from the centre label.
  const scan = color => frame.locator('canvas').first().evaluate((canvas,hex)=>{
    const { width,height } = canvas
    const px = canvas.getContext('2d').getImageData(0,0,width,height).data
    const result = []
    for (let y=0;y<height;y++) {
      const runs = []
      let len = 0
      for (let x=0;x<width*.3;x++) {
        const i = (y*width+x)*4
        if ((px[i]<<16 | px[i+1]<<8 | px[i+2]) === hex) len++
        else if (len) { runs.push(len); len = 0 }
      }
      runs.push(len)
      if (runs.reduce((a,b)=>a+b,0)>width*.06) result.push({ long: Math.max(...runs), total: runs.reduce((a,b)=>a+b,0) })
    }
    return result
  },parseInt(color.slice(1),16))
  const ids = (await verify()).map(s=>s.id).sort()
  for (const [label,props] of expected) {
    const rows = await scan(props.linecolor)
    assert.equal(rows.length,props.linewidth,label)
    assert.ok(rows.every(({long,total})=>props.linestyle===0 ? total>200 && long>40 : props.linestyle===1 ? long<=4 : long>=10 && long<40), JSON.stringify(rows))
    console.log(label,rows)
  }
  await ui(async ({click,save,fill})=>{
    const long = 'R'.repeat(64)
    const p = expected.get('Resistencia')
    await click(row(1)+'[data-action=edit]')
    await fill('#name',long)
    await click('[data-key=width][data-value="1"]')
    await save()
    expected.delete('Resistencia')
    expected.set(long,{...p,linewidth:1})
    await check()
    await eventually(async()=>assert.equal((await scan(p.linecolor)).length,1))
    await click(row(1)+'[data-action=edit]')
    await fill('#name','Resistencia')
    await click('[data-key=width][data-value="4"]')
    await save()
    expected.delete(long)
    expected.set('Resistencia',p)
    assert.deepEqual((await check()).map(s=>s.id).sort(),ids)
  })
  console.log('Píxeles de los tres trazos, grosores 1–4 y etiqueta de 64 caracteres OK')
}

async function sources() {
  async function choose(from,to) {
    await page.locator('.bit-dropdown-trigger').getByText(from,{exact:true}).hover()
    await page.locator('.bit-dropdown:visible').getByText(to,{exact:true}).click()
    await page.mouse.move(10,10)
    await page.locator('.bit-dropdown-trigger').getByText(to,{exact:true}).waitFor()
    await wait(1000)
  }
  let previous='Last price'
  for (const source of ['Mark price','Index price']) {
    await choose(previous,source)
    previous=source
    await eventually(async()=>assert.ok((await inventory()).every(s=>s.id===manual.id)))
  }
  await choose(previous,'Last price')
  await ready(btc)
  await check()
  const old = await box.elementHandle()
  await choose('TradingView','Standard')
  assert.equal(await box.count(),0)
  await choose('Standard','TradingView')
  await ready(btc)
  assert.ok(!await old.evaluate(el=>el.isConnected))
  await check()
  console.log('Mark, Index, desconexión y nuevo marco OK')
}

async function rapid() {
  const snapshot = await preferences()
  const ids = (await verify()).map(s=>s.id).sort()
  // Stress storage.onChanged without using page events to issue commands.
  await worker().evaluate(async ({snapshot,prefsKey})=>{
    const line = snapshot.lines.find(l=>l.name==='Soporte')
    const original = line.price
    for (let i=1;i<=10;i++) {
      line.price = i===10 ? original : (Number(original)+i).toFixed(1)
      snapshot.revision++
      await chrome.storage.local.set({[prefsKey]:snapshot})
      await new Promise(resolve=>setTimeout(resolve,25))
    }
  },{snapshot,prefsKey})
  await wait(650)
  assert.deepEqual((await verify()).map(s=>s.id).sort(),ids)
  // Delay native results only in this test, leaving actual creation and
  // removal in TradingView. Start an add while a removal is still pending.
  await box.evaluate((frame,swap)=>{
    const c = (swap ? frame.contentWindow.tradingViewApi : window.tvWidget).activeChart()
    const {createShape,removeEntity} = c
    const pending = {creates:0,removes:0}
    const delay = () => new Promise(resolve=>setTimeout(resolve,600))
    c.createShape = async (...args)=>{
      const id = await createShape.apply(c,args)
      pending.creates++
      await delay()
      return id
    }
    c.removeEntity = async (...args)=>{
      pending.removes++
      await delay()
      return removeEntity.apply(c,args)
    }
    window.testDelays = {pending,restore(){ Object.assign(c,{createShape,removeEntity}) }}
  },swap)
  try {
    const make = async enabled=>worker().evaluate(async ({prefsKey,enabled})=>{
      const p = (await chrome.storage.local.get(prefsKey))[prefsKey]
      p.enabled = enabled
      p.revision++
      await chrome.storage.local.set({[prefsKey]:p})
    },{prefsKey,enabled})
    await make(false)
    await page.waitForFunction(()=>window.testDelays.pending.removes===3)
    await make(true)
    await page.waitForFunction(()=>window.testDelays.pending.creates===3)
    await make(false)
    await page.waitForFunction(()=>window.testDelays.pending.removes===6)
    await eventually(async()=>assert.deepEqual(await inventory(),[manual]))
    await make(true)
    await wait(1400)
    await verify()
  } finally {
    await page.evaluate(()=>{window.testDelays.restore(); delete window.testDelays})
  }
  console.log('Diez cambios, altas y retiradas con retardo inyectado OK')
}
