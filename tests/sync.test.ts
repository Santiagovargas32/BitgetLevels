import test from 'node:test'
import assert from 'node:assert/strict'
import { Market, autoKey, syncKey } from '../src/sync.ts'
import { marketKey, readValues, prefsKey } from '../src/model.ts'
import { day, midnight } from '../src/calendar.ts'
import { HttpError } from '../src/client.ts'
import sample from './bitget-2026-12-13.json' with {type:'json'}

const monday = midnight(sample.requestTime)+day
function lab() {
  const x = {
    calls:0, now:sample.requestTime, alarm:null, granted:true, store:{},
    get sync() { return this.store[syncKey] },
    get cache() { return readValues(this.store[marketKey],this.now) },
    payload:async () => sample
  }
  const restart = () => new Market({
    clock:()=>x.now,
    read:async()=>structuredClone(x.store),
    save:async patch=>{
      assert.ok(!(prefsKey in patch))
      Object.assign(x.store,structuredClone(patch))
    },
    allowed:async()=>x.granted,
    schedule:async when=>{ x.alarm=when },
    download:async()=>{ x.calls++; return x.payload() }
  })
  return {x,market:restart(),restart}
}

test('dos pestañas y diez clics comparten una petición, tres clics secuenciales añaden tres',async()=>{
  const {x,market} = lab()
  const gate = Promise.withResolvers()
  x.payload=()=>gate.promise
  x.store[autoKey]=true
  const a=market.check(), b=market.check()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(x.sync.pending)
  const clicks = Array.from({length:10},()=>market.refresh())
  gate.resolve(sample)
  await Promise.all([a,b,...clicks])
  assert.equal(x.calls,1)
  assert.equal(x.cache.revision,1)
  for(let i=0;i<3;i++) await market.refresh()
  assert.equal(x.calls,4)
  assert.equal(x.alarm,monday+30000)
  await market.automatic(false)
  assert.equal(x.alarm,null)
  await market.refresh()
  assert.equal(x.calls,5)
  assert.equal(x.alarm,null)
})

test('reinicio de worker, pérdida de alarma, suspensión, publicación tardía y recuperación parcial',async()=>{
  const {x,market,restart} = lab()
  await market.automatic(true)
  x.alarm=null
  await restart().check()
  assert.equal(x.alarm,monday+30000)
  assert.equal(x.calls,1)
  x.now=monday
  await restart().check()
  assert.equal(x.calls,1)
  x.now=x.alarm
  const data=sample.data.slice(1).filter(row=>+row[0]!==monday-7*day)
  x.payload=async()=>({...sample,requestTime:x.now,data})
  await restart().check()
  assert.equal(x.calls,2)
  assert.equal(x.cache.values.MH.price,'48743.3')
  assert.equal(x.cache.values.PDH.price,'48719.9')
  assert.ok(!x.cache.values.PWH && !x.cache.values.DO)
  assert.match(x.sync.error,/Faltan/)
  assert.equal(x.sync.lastSuccess,sample.requestTime)
  assert.equal(x.alarm,x.now+60000)
  x.now=x.alarm
  x.payload=async()=>({...sample,requestTime:x.now,data:[...sample.data.slice(1),[String(monday),'48000','49000','47000','48000','0','0']]})
  await restart().check()
  assert.equal(x.cache.values.DO.price,'48000.0')
  assert.equal(x.sync.error,'')
  x.now+=6*day
  x.payload=async()=>{throw new TypeError()}
  await restart().check()
  assert.equal(x.calls,4)
  assert.match(x.sync.error,/conexión/)
  assert.deepEqual(Object.keys(x.cache.values),['WO','PWH','PWL'])
})

test('HTTP 429 limita también el botón, la espera crece y los reintentos se agotan',async()=>{
  const {x,market,restart}=lab()
  x.payload=async()=>{throw new HttpError(new Response(null,{status:429,headers:{'Retry-After':'120'}}))}
  await market.automatic(true)
  assert.match(x.sync.error,/429/)
  assert.equal(x.alarm,x.now+120000)
  await assert.rejects(market.refresh(),/esperar/)
  await restart().check()
  assert.equal(x.calls,1)
  x.now=x.alarm
  x.payload=async()=>{throw new DOMException('timeout','TimeoutError')}
  await restart().check()
  assert.match(x.sync.error,/agotado/)
  assert.equal(x.alarm,x.now+180000)
  x.now=x.alarm
  x.payload=async()=>({code:'40001'})
  await restart().check()
  await restart().check()
  assert.match(x.sync.error,/40001/)
  assert.equal(x.alarm,monday+30000)
  assert.equal(x.calls,3)
})

test('descarta respuestas anteriores a la revisión o al cierre, conserva solo lo vigente sin automatización',async()=>{
  const {x,market,restart}=lab()
  await market.refresh()
  x.payload=async()=>({...sample,requestTime:x.now-1})
  await market.refresh()
  assert.equal(x.cache.revision,1)
  assert.match(x.sync.error,/anterior/)
  x.payload=async()=>{x.store[marketKey].revision++;return sample}
  await market.refresh()
  assert.equal(x.cache.revision,2)
  assert.match(x.sync.error,/revisión/)
  x.payload=async()=>{x.now=monday+40000;return sample}
  await market.refresh()
  await restart().check()
  assert.equal(x.calls,4)
  assert.equal(x.alarm,null)
  assert.deepEqual(Object.keys(x.cache.values),['MH','ML','MEQ'])
  x.now+=day
  await restart().check()
  assert.deepEqual(x.cache.values,{})
  assert.equal(x.calls,4)
})

test('denegación, revocación en vuelo y reinicio interrumpido',async()=>{
  const {x,market,restart}=lab()
  x.granted=false
  await assert.rejects(market.automatic(true),/permiso/)
  await assert.rejects(market.refresh(),/permiso/)
  assert.equal(x.calls,0)
  x.granted=true
  x.payload=async()=>{ await market.revoke();return sample }
  await market.automatic(true)
  assert.equal(x.store[autoKey],false)
  assert.equal(x.alarm,null)
  assert.equal(x.cache.revision,0)
  x.sync.pending=true
  await restart().check()
  assert.equal(x.sync.pending,false)
  assert.match(x.sync.error,/interrumpida/)
})
