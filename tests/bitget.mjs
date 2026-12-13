import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { popup } from './popup.mjs'

const dir = resolve('dist')
const swap = process.argv.includes('--trade-swap')
const browser = process.env.BRAVE_PATH
const ctx = await chromium.launchPersistentContext('', {
  ...(browser ? { executablePath: browser } : { channel: 'chromium' }),
  headless: true, chromiumSandbox: true, locale: 'en-US',
  viewport: { width: 1700, height: 1050 }, deviceScaleFactor: 1,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir]
})
const page = ctx.pages()[0]
const box = page.locator('iframe[title="Financial Chart"]')
const frame = box.contentFrame()
const btc = 'BTCUSDT'
const eth = 'ETHUSDT'
const base = 'https://www.bitget.com/' + (swap ? 'trade-swap' : 'futures') + '/usdt/'
page.setDefaultTimeout(8000)

async function ready(symbol) {
  await page.waitForURL(base + symbol, { timeout: 20000, waitUntil: 'domcontentloaded' })
  await page.waitForFunction(({s, swap}) => {
    try {
      const api = swap ? document.querySelector('iframe[title="Financial Chart"]').contentWindow.tradingViewApi : window.tvWidget
      const c = api.activeChart()
      return c.symbolExt().name === s && c.dataReady()
    } catch { return false }
  }, {s: symbol, swap}, { timeout: 30000 })
  await wait(1600)
}

const inventory = () => box.evaluate((frame, swap) => {
  const c = (swap ? frame.contentWindow.tradingViewApi : window.tvWidget).activeChart()
  return c.getAllShapes().map(({ id, name }) => {
    const s = c.getShapeById(id)
    return { id, name, price: s.getPoints()[0].price, label: s.getProperties().text,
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

try {
  console.log(browser || 'Chrome for Testing', ctx.browser().version(), base)
  await page.goto(base + btc, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await ready(btc)
  const manual = await drawManual()
  const price = manual.price
  const verify = async expected => {
    const all = await inventory()
    assert.equal(all.length, 2)
    assert.deepEqual(all.find(s => s.id === manual.id), manual)
    const own = all.find(s => s.label === 'EX-TEST')
    assert.equal(own.name, 'horizontal_line')
    assert.equal(own.price, expected)
    assert.ok(!own.saved && !own.editable && !own.selectable)
    return own.id
  }
  const blue = await center([41,98,255])
  assert.match(await popup(ctx, price), /Sincronizada/)
  const id = await verify(price)
  const pink = await center([232,44,161])
  console.log({ price, blue, pink })
  assert.ok(Math.abs(blue - pink) <= 1)
  const next = Number((price + 0.1).toFixed(1))
  await popup(ctx, next)
  assert.equal(await verify(next), id)
  for (const symbol of [eth, btc]) {
    if (swap) await page.goto(base + symbol, { waitUntil: 'domcontentloaded', timeout: 30000 })
    else await page.getByText(symbol, { exact: true }).first().click()
    await ready(symbol)
    if (symbol === eth) assert.deepEqual(await inventory(), [])
    else await verify(next)
    console.log(symbol, 'OK')
  }
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await ready(btc)
  await verify(next)
  await popup(ctx, null)
  assert.deepEqual(await inventory(), [manual])
  console.log('Recarga y retirada selectiva OK')
} finally {
  await ctx.close()
}
