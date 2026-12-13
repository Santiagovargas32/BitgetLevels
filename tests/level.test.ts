import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Level, validPrice, type Chart, type Target, type Point } from '../src/level.ts'
import { compatible } from '../src/detect.ts'

function shape(price: number) {
  return {
    price,
    getPoints() { return [{ price: this.price, time: 100 }] },
    setPoints([point]: Point[]) { this.price = point!.price },
    getProperties: () => ({ text: 'EX-TEST', showLabel: true, showPrice: true }),
    isSavingEnabled: () => false, isSelectionEnabled: () => false, isUserEditEnabled: () => false
  }
}

function fixture(delay = Promise.resolve()) {
  const manual = shape(47850.1)
  const shapes = new Map([['manual', manual]])
  let creates = 0
  const chart: Chart = {
    getAllShapes: () => Array.from(shapes.keys(), id => ({ id, name: 'horizontal_line' })),
    getShapeById: id => shapes.get(id)!,
    async createShape(point, config) {
      assert.equal(config.lock && config.disableSave && config.disableUndo && config.disableSelection, true)
      assert.equal(config.shape, 'horizontal_line')
      const id = String(++creates)
      await delay
      shapes.set(id, shape(point.price))
      return id
    },
    removeEntity(id) { assert.notEqual(id, 'manual'); shapes.delete(id) }
  }
  const target = { chart, frame: {}, time: 100, inRange: true }
  return { target, shapes, manual }
}

test('precio positivo decimal exacto, sin redondeo ni notación exponencial', () => {
  for (const p of ['0.1','47850.1','999999999','1.0']) assert.ok(validPrice(p))
  for (const p of [0,null,'0','-1','1e4','1.23','10,2','Infinity','1000000000','']) assert.ok(!validPrice(p))
})

test('coincidencia estricta de ruta, mercado, serie y tick', () => {
  const path = '/futures/usdt/BTCUSDT'
  const f = { name:'BTCUSDT', exchange:'Bitget', description:'BTCUSDT perpetual last price',
    type:'futures', pricescale:10, minmov:'1' }
  assert.ok(compatible(path,f.name,f))
  assert.ok(!compatible(path,'ETHUSDT',f))
  assert.ok(!compatible('/futures/usdt/ETHUSDT',f.name,f))
  for (const change of [{description:'BTCUSDT perpetual mark price'}, {pricescale:100}, {minmov:2},
    {exchange:'Other'}, {name:'ETHUSDT'}, {type:'spot'}]) assert.ok(!compatible(path,f.name,{...f,...change}))
})

test('ambos mundos cubren las dos rutas de futuros sin ampliar el dominio', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'))
  assert.deepEqual(manifest.content_scripts.map((s: {world: string}) => s.world), ['MAIN', 'ISOLATED'])
  for (const script of manifest.content_scripts) {
    assert.deepEqual(script.matches, ['https://www.bitget.com/futures/usdt/*', 'https://www.bitget.com/trade-swap/usdt/*'])
  }
})

test('trade-swap exige el ticker de Last Price y la ruta del mismo contrato', () => {
  const path = '/trade-swap/usdt/BTCUSDT'
  const ticker = 'FUTURES:BTCUSDT_UMCBL'
  const feed = { name:'BTCUSDT', exchange:'Bitget', description:'BTCUSDT Perpetual Last price',
    type:'futures', pricescale:10, minmov:1, ticker }
  assert.ok(compatible(path,ticker,feed))
  for (const other of ['FUTURES_MARK_PRICE:BTCUSDT_UMCBL','FUTURES_INDEX_PRICE:BTCUSDT_UMCBL','BTCUSDT']) {
    assert.ok(!compatible(path,other,{...feed,ticker:other}))
    assert.ok(!compatible(path,ticker,{...feed,ticker:other}))
  }
  for (const other of ['/trade-swap/usdt/ETHUSDT','/trade-swap/usdc/BTCUSDT','/spot/usdt/BTCUSDT','/futures/usdt/BTCUSDT']) {
    assert.ok(!compatible(other,ticker,feed))
  }
})

test('actualiza en sitio, resiste refrescos y solo retira su instancia', async () => {
  const { target, shapes, manual } = fixture()
  const level = new Level(() => target)
  await Promise.all(Array.from({length:10}, () => level.request('47850.1')))
  assert.equal(shapes.size, 2)
  target.inRange = false
  await level.request('47850.2')
  assert.equal(level.status, 'Fuera de rango')
  assert.equal(shapes.get('1')?.price, 47850.2)
  await level.request(null)
  assert.deepEqual([...shapes.values()], [manual])
  assert.equal(manual.price, 47850.1)
})

test('una respuesta tardía del marco anterior se retira antes de crear en el nuevo', async () => {
  const deferred = Promise.withResolvers<void>()
  const old = fixture(deferred.promise), fresh = fixture()
  let current = old.target
  const level = new Level(() => current)
  const pending = level.request('1')
  current = fresh.target
  await level.request('2')
  deferred.resolve()
  await pending
  assert.deepEqual([...old.shapes.values()], [old.manual])
  assert.deepEqual([...fresh.shapes.keys()], ['manual','1'])
  assert.equal(fresh.shapes.get('1')?.price, 2)
})

test('cancelar durante createShape no deja residuos', async () => {
  const deferred = Promise.withResolvers<void>()
  const { target, shapes } = fixture(deferred.promise)
  const level = new Level(() => target)
  const pending = level.request('1')
  await level.request(null)
  deferred.resolve()
  await pending
  assert.deepEqual([...shapes.keys()], ['manual'])
})

test('sin acceso espera, suspende y recupera una sola línea', async () => {
  const { target, shapes } = fixture()
  let current: Target | null = null
  const level = new Level(() => current)
  await level.request('1')
  assert.equal(level.status, 'Suspendida')
  current = target
  await level.refresh()
  assert.equal(shapes.size, 2)
  current = null
  await level.refresh()
  assert.equal(shapes.size, 1)
  current = target
  await level.refresh()
  assert.equal(shapes.size, 2)
})

test('un ID reutilizado no autoriza a eliminar otra línea', async () => {
  const { target, shapes } = fixture()
  const level = new Level(() => target)
  await level.request('1')
  const user = shape(1)
  shapes.set('1',user)
  await level.request(null)
  assert.equal(shapes.get('1'),user)
})

test('al cambiar de símbolo el inventario oculta BTC pero su ID sigue vivo', async () => {
  const { target, shapes } = fixture()
  let btc = true
  const all = target.chart.getAllShapes
  target.chart.getAllShapes = () => btc ? all() : []
  const level = new Level(() => btc ? target : null)
  await level.request('47850.1')
  btc = false
  await level.refresh()
  assert.deepEqual([...shapes.keys()], ['manual'])
  btc = true
  await level.refresh()
  assert.equal(shapes.size, 2)
})
