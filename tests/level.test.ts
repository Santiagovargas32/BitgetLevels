import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Levels, type Chart, type Target, type Point } from '../src/level.ts'
import { validPrice, initialStyle, scope, type Drawing } from '../src/model.ts'
import { compatible } from '../src/detect.ts'
import { request, status } from '../src/protocol.ts'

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

function line(id = 'm-a', price = '47850.1'): Drawing {
  return { ...scope, id, price, name: id, style: { ...initialStyle }, kind: 'manual' }
}

function shape(price: number, props: Record<string, unknown> = {}) {
  return {
    price, writes: 0, props,
    getPoints() { return [{ price: this.price, time: 100 }] },
    setPoints([point]: Point[]) { this.price = point!.price; this.writes++ },
    getProperties() { return this.props },
    setProperties(p) { Object.assign(this.props, p); this.writes++ },
    isSavingEnabled: () => false, isSelectionEnabled: () => false, isUserEditEnabled: () => false
  }
}

function fixture(create = Promise.resolve(), remove = Promise.resolve()) {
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
      if (id === '1') await create
      shapes.set(id, shape(point.price, { ...config.overrides, text: config.text }))
      return id
    },
    async removeEntity(id, options) {
      assert.ok(options.disableUndo)
      assert.notEqual(id, 'manual')
      await remove
      shapes.delete(id)
    }
  }
  const target = { chart, frame: {}, time: 100, range: { from: 45000, to: 48000 } }
  let current: Target | null = target
  const levels = new Levels(() => levels.sync(current))
  async function send(seq: number, lines: Drawing[], next: Target | null = current) {
    levels.request(seq, lines)
    current = next
    const result = levels.sync(current)
    await levels.settled()
    return result
  }
  return { target, shapes, manual, send, levels }
}

test('mismo precio, diez cambios rápidos y sondeos sin reescribir lo intacto', async () => {
  const { shapes, manual, send, levels } = fixture()
  const b = line('m-b')
  await send(1, [line(), b])
  await Promise.all(Array.from({ length: 10 }, (_,i) => send(i+2,[line('m-a',String(i+1)),b])))
  for (let i=0; i<10; i++) await send(1,[])
  assert.equal(shapes.size, 3)
  assert.equal(shapes.get('1').price,10)
  assert.equal(shapes.get('2').writes,0)
  assert.equal((await send(12,[line('m-a','10'), b])).states[0].state,'Fuera de rango')
  await send(13,[b])
  await levels.settled()
  assert.deepEqual([...shapes.keys()],['manual','2'])
  assert.equal(manual.writes,0)
})

test('creación tardía de otro marco y reentrada sin duplicados', async () => {
  const d = Promise.withResolvers<void>()
  const old = fixture(d.promise), fresh = fixture()
  const pending = old.send(1,[line()])
  void old.send(2,[line('m-a','2')], fresh.target)
  d.resolve()
  await pending
  await old.levels.settled()
  assert.deepEqual([...old.shapes.values()],[old.manual])
  assert.deepEqual([...fresh.shapes.keys()],['manual','1'])
  assert.equal(fresh.shapes.get('1').price,2)
})

test('ocultar o borrar durante alta, reactivar durante retirada sin bloquear otros IDs', async () => {
  const d = Promise.withResolvers<void>(), r = Promise.withResolvers<void>()
  const { shapes, send, levels } = fixture(d.promise,r.promise)
  const b = line('m-b')
  const pending = send(1,[line(),b])
  void send(2,[b])
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(shapes.has('2'))
  d.resolve()
  await new Promise(resolve => setImmediate(resolve))
  void send(3,[line('m-a','9'),b])
  r.resolve()
  await pending
  await levels.settled()
  assert.deepEqual([...shapes.keys()],['manual','2','3'])
  assert.equal(shapes.get('3').price,9)
})

test('sin acceso suspende, recupera y no retira IDs reciclados', async () => {
  const { target, shapes, send } = fixture()
  assert.equal((await send(1,[line()],null)).states[0].state,'Suspendida')
  await send(2,[line()],target)
  assert.equal(shapes.size,2)
  await send(3,[line()],null)
  assert.equal(shapes.size,1)
  await send(4,[line()],target)
  const user = shape(1)
  shapes.set('2',user)
  await send(5,[])
  assert.equal(shapes.get('2'),user)
  assert.equal(user.writes,0)
})

test('al cambiar de símbolo el inventario oculta BTC pero su ID sigue vivo', async () => {
  const { target, shapes, send } = fixture()
  await send(1,[line()])
  target.chart.getAllShapes = () => []
  await send(2,[line()],null)
  assert.deepEqual([...shapes.keys()],['manual'])
  await send(3,[line()],target)
  assert.equal(shapes.size,2)
})

test('setProperties actualiza, si se ignora recrea solo el ID afectado', async () => {
  const { shapes, send, levels } = fixture()
  const a = line(), b = line('m-b')
  await send(1,[a,b])
  a.name = 'Soporte'
  a.style.width = 3
  await send(2,[a,b])
  assert.equal(shapes.get('1').props.text,'Soporte')
  assert.equal(shapes.get('1').props.linewidth,3)
  shapes.get('1').setProperties = () => {}
  a.style.stroke = 2
  await send(3,[a,b])
  await levels.settled()
  assert.deepEqual([...shapes.keys()],['manual','2','3'])
  assert.equal(shapes.get('3').props.linestyle,2)
  assert.equal(shapes.get('2').writes,0)
})

test('estilo imposible se comunica sin bucle de recreación', async () => {
  const { target, shapes, send } = fixture()
  const create = target.chart.createShape
  target.chart.createShape = async (...args) => {
    const id = await create(...args)
    shapes.get(id).props.linewidth = 9
    shapes.get(id).setProperties = undefined
    return id
  }
  await send(1,[line()])
  for (let i=0;i<5;i++) assert.equal((await send(2,[line()])).states[0].state,'Estilo incompatible')
  assert.deepEqual([...shapes.keys()],['manual'])
})

test('puente versionado, limitado y asociado a IDs y revisión vigentes', () => {
  const packet = { version: 1, seq: 4, lines: Array.from({length:64},(_,i) => line('m-'+i)) }
  assert.deepEqual(request(JSON.stringify(packet)),packet)
  for (const bad of [{version:2},{seq:-1},{lines:[line(),line()]},{lines:[{...line(),source:'MARK'}]},
    {lines:[line('x')]},{lines:[line('m-a','1.22')]},{lines:Array(74).fill(line())}])
    assert.equal(request(JSON.stringify({...packet,...bad})),undefined)
  const report = {version:1,seq:4,method:'API',symbol:'BTCUSDT',interval:'60',reason:'OK',ready:true,cleanup:false,
    states:packet.lines.map(l=>({id:l.id,state:'Sincronizada'}))}
  assert.deepEqual(status(JSON.stringify(report),packet),report)
  for (const bad of [{seq:3},{states:[]},{states:Array(64).fill(report.states[0])},{reason:'x'.repeat(20000)}])
    assert.equal(status(JSON.stringify({...report,...bad}),packet),undefined)
})

test('MAIN comparte sondeo y libera suscripciones al cambiar de marco, suspender y volver', async t => {
  const page = new EventTarget()
  const doc = new EventTarget()
  const location = new URL('https://www.bitget.com/futures/usdt/BTCUSDT')
  const src = 'blob:' + location.origin + '/test'
  const widget = () => {
    const {target, shapes} = fixture()
    const frame = {src,clientWidth:800,clientHeight:400,contentDocument:{},contentWindow:{location:{href:src}}}
    const listeners = new Map()
    const subscription = () => ({
      subscribe(owner,callback) { listeners.set(callback, (listeners.get(callback) ?? 0)+1) },
      unsubscribe(owner,callback) { listeners.set(callback, listeners.get(callback)-1) }
    })
    const chart = Object.assign(target.chart,{
      symbol:()=>scope.contract, resolution:()=>'60', dataReady:()=>true,
      symbolExt:()=>({name:scope.contract,description:'BTCUSDT perpetual last price',
        type:'futures',exchange:'Bitget',pricescale:10,minmov:1}),
      getPanes:()=>[{getMainSourcePriceScale:()=>({getVisiblePriceRange:()=>target.range})}],
      getVisibleRange:()=>({from:1,to:2}),
      onSymbolChanged:subscription, onIntervalChanged:subscription, onVisibleRangeChanged:subscription
    })
    return { _iFrame:frame, activeChart:()=>chart, shapes, listeners }
  }
  const first = widget(), next = widget()
  page.tvWidget = first
  let inspections = 0
  doc.querySelectorAll = () => { inspections++; return [page.tvWidget._iFrame] }
  const globals = {window:page,top:page,document:doc,location,getComputedStyle:()=>({visibility:'visible'})}
  Object.assign(globalThis,globals)
  t.after(()=>{ for (const key of Object.keys(globals)) delete globalThis[key] })
  const timer = t.mock.method(globalThis,'setInterval',()=>0)
  await import('../src/main.ts')
  const tick = () => new Promise(resolve=>setImmediate(resolve))
  const lines = Array.from({length:12},(_,i)=>line('m-'+i))
  doc.dispatchEvent(new CustomEvent('bl:request',{detail:JSON.stringify({version:1,seq:1,lines})}))
  await tick()
  assert.equal(first.shapes.size,13)
  assert.equal(timer.mock.callCount(),1)
  const [poll,ms] = timer.mock.calls[0].arguments
  assert.equal(ms,500)
  inspections = 0
  for (let i=0;i<10;i++) { poll(); await tick() }
  assert.equal(inspections,10)
  assert.deepEqual([...first.listeners.values()],[3])
  page.tvWidget = next
  poll()
  await tick()
  assert.deepEqual([...first.listeners.values()],[0])
  assert.deepEqual([...next.listeners.values()],[3])
  assert.equal(first.shapes.size,1)
  assert.equal(next.shapes.size,13)
  page.dispatchEvent(new Event('pagehide'))
  await tick()
  assert.deepEqual([...next.listeners.values()],[0])
  assert.equal(next.shapes.size,1)
  page.dispatchEvent(new Event('pageshow'))
  await tick()
  assert.deepEqual([...next.listeners.values()],[3])
  assert.equal(next.shapes.size,13)
})

test('una regla visible cambia de periodo sin sustituir el dibujo ni alterar la manual coincidente', async t => {
  t.mock.timers.enable({apis:['Date']})
  const { defaults, drawings, readValues, scope } = await import('../src/model.ts')
  const { send, shapes } = fixture()
  const p = defaults()
  const values = (period: string, price: string) => {
    const now = Date.parse(period) + 86400000
    t.mock.timers.setTime(now)
    return drawings(p,readValues({ ...scope, version:2, revision:1, calculatedAt:now, requestTime:now,
      values:{PDH:{period,price}} },now),now)
  }
  const manual = line()
  await send(1,[manual,...values('2026-12-10',manual.price)])
  const rule = shapes.get('2')
  await send(2,[manual,...values('2026-12-11','48000.1')])
  assert.equal(shapes.get('2'),rule)
  assert.equal(rule.price,48000.1)
  assert.equal(rule.writes,1)
  assert.equal(shapes.get('1').writes,0)
  assert.equal(shapes.get('1').price,47850.1)
})

test('una retirada fallida conserva la referencia y permite reintentar sin afectar a otra línea', async () => {
  const { target, shapes, send } = fixture()
  const b = line('m-b')
  await send(1,[line(),b])
  const remove = target.chart.removeEntity
  target.chart.removeEntity = () => { throw Error('sin acceso') }
  await send(2,[b])
  assert.ok((await send(3,[b])).cleanup)
  target.chart.removeEntity = remove
  await send(4,[b])
  assert.deepEqual([...shapes.keys()],['manual','2'])
  assert.equal(shapes.get('2').writes,0)
  assert.ok(!(await send(5,[b])).cleanup)
})

test('martes combina rótulos y precios de eje, mantiene IDs y retira solo lo caducado al despertar', async t=>{
  const { defaults, drawings } = await import('../src/model.ts')
  const { calculate } = await import('../src/candles.ts')
  const now=Date.parse('2026-12-15T12:00Z')
  t.mock.timers.enable({apis:['Date'],now})
  const { result } = calculate({code:'00000',requestTime:now,data:[
    [String(Date.parse('2026-12-14')),'47500','47800','47000','47400','1','1']
  ]},now)
  const { send, shapes, levels, target } = fixture()
  const p = defaults()
  const collection=()=>drawings(p,result)
  await send(1,collection())
  assert.equal(shapes.size,5)
  assert.deepEqual(['1','2','3','4'].map(id=>shapes.get(id)).map(s=>[s.props.text,s.props.showPrice]),
    [['PDH · MH',true],['PDL · ML',true],['',false],['',false]])
  const mh=shapes.get('3')
  p.hidden.push('PDH')
  await send(2,collection())
  assert.ok(!shapes.has('1'))
  assert.equal(shapes.get('3'),mh)
  assert.equal(mh.props.text,'MH')
  assert.equal(mh.props.showPrice,true)
  t.mock.timers.setTime(now+86400000)
  levels.sync(target)
  await levels.settled()
  assert.deepEqual([...shapes.keys()],['manual','3','4'])
  assert.equal(shapes.get('4').props.text,'ML')
  assert.equal(shapes.get('4').props.showPrice,true)
  t.mock.timers.setTime(now+7*86400000)
  levels.sync(target)
  await levels.settled()
  assert.deepEqual([...shapes.keys()],['manual'])
})
