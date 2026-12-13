import test from 'node:test'
import assert from 'node:assert/strict'
import sample from './bitget-2026-12-13.json' with {type:'json'}
import { calculate, mondayRange } from '../src/candles.ts'
import { day, midnight, periods } from '../src/calendar.ts'
import { defaults, drawings, readValues, rules } from '../src/model.ts'
import { candlesURL, download, HttpError } from '../src/client.ts'

const sunday = sample.requestTime
const monday = midnight(sunday) + day
const tuesday = monday + day
const prices = result => Object.fromEntries(rules.map(id=>[id,result.values[id]?.price]))
const jira = { PDH:'48278.6', PDL:'46915.5', MH:'48743.3', ML:'45836.7', MEQ:'47290.0',
  DO:'47603.3', WO:'46400.1', PWH:'61922.6', PWL:'40791.6' }

test('respuesta pública diaria del 13/12, 15 filas, en cualquier orden y sin mutar',()=>{
  const data = structuredClone(sample.data)
  for (const rows of [data,data.toReversed(),[...data.slice(7),...data.slice(0,7)]]) {
    const {result,missing} = calculate({...sample,data:rows},sunday)
    assert.deepEqual(missing,[])
    assert.deepEqual(prices(result),{...jira,PWH:'61486.1'})
    assert.equal(mondayRange(result),'2906.6')
    assert.deepEqual(readValues(result,sunday),result)
    assert.equal(result.values.PWH.period,'2026-11-30')
    assert.equal(result.values.MH.period,'2026-12-07')
  }
  assert.deepEqual(data,sample.data)
})

test('vector de EX-4 a las 19:43 UTC con máximo semanal de Jira simulado',()=>{
  const input = structuredClone(sample)
  input.requestTime = Date.parse('2026-12-13T19:43Z')
  input.data[2][2] = jira.PWH
  for (const data of [input.data,input.data.toReversed()])
    assert.deepEqual(prices(calculate({...input,data},input.requestTime).result),jira)
})

test('domingo → lunes → martes a medianoche, nada de extremos de una vela abierta',()=>{
  const data = [...sample.data.slice(1),[String(monday),'48000','51000.1','44000','50000','0','0']]
  assert.equal(periods(monday-1).WO,'2026-12-07')
  const m = calculate({code:'00000',requestTime:monday,data},monday).result
  assert.deepEqual(prices(m),{PDH:'48719.9',PDL:'47406.1',DO:'48000.0',WO:'48000.0',
    MH:'48743.3',ML:'45836.7',MEQ:'47290.0',PWH:'51075.5',PWL:'45625.0'})
  assert.equal(periods(tuesday-1).MH,'2026-12-07')
  const {result,missing} = calculate({code:'00000',requestTime:tuesday,data},tuesday)
  assert.deepEqual(missing,['DO'])
  assert.deepEqual(result.values.MH,result.values.PDH)
  assert.deepEqual(result.values.ML,result.values.PDL)
  assert.deepEqual(result.values.MEQ,{price:'47500.1',exact:'47500.05',period:'2026-12-14'})
  assert.deepEqual(readValues(result,tuesday),result)
})

test('fin de año, mes, cambios de hora en Madrid y suspensión',()=>{
  assert.equal(periods(Date.parse('2027-01-01')).PDH,'2026-12-31')
  assert.equal(periods(Date.parse('2027-01-01')).WO,'2026-12-28')
  assert.equal(periods(Date.parse('2026-03-30T01:59:59+02:00')).DO,'2026-03-29')
  assert.equal(periods(Date.parse('2026-10-26T01:00+01:00')).DO,'2026-10-26')
  const raw = calculate(sample,sunday).result
  const p = defaults(true)
  assert.deepEqual(Object.keys(readValues(raw,monday).values).sort(),['MEQ','MH','ML'])
  assert.deepEqual(drawings(p,raw,monday).map(l=>l.id),['MH','ML','MEQ'])
  assert.deepEqual(drawings(p,raw,tuesday),[])
  assert.deepEqual(readValues(raw,tuesday+5*day).values,{})
  for (const version of [1,2]) {
    const old = {...raw,version,values:{PDH:{period:'2020-01-01',price:'12'}}}
    assert.deepEqual(drawings(p,readValues(old,sunday),sunday),[])
  }
  assert.deepEqual(readValues({...raw,source:'MARK'},sunday).values,{})
})

test('huecos y OHLC inválido afectan solo a periodos dependientes',()=>{
  for (const malformed of ['2.34','0','-1','1e6','44000','9999999999','NaN',null]) {
    const input = structuredClone(sample)
    input.data[8][2] = malformed
    assert.deepEqual(calculate(input,sunday).missing,['MH','ML','MEQ','WO'])
  }
  const input = structuredClone(sample)
  input.data[2].pop()
  assert.deepEqual(calculate(input,sunday).missing,['PWH','PWL'])
  input.data.splice(13,1)
  assert.deepEqual(calculate(input,sunday).missing,['PDH','PDL','PWH','PWL'])
  assert.deepEqual(calculate({...sample,data:[]},sunday).missing,rules)
})

test('rechaza errores de negocio, origen temporal antiguo, duplicados y timestamps inválidos',()=>{
  for (const code of ['40001',0,undefined]) assert.throws(()=>calculate({...sample,code},sunday))
  assert.throws(()=>calculate(sample,monday))
  for (const invalid of ['0',String(monday),String(sunday),sample.data[3][0],123,null]) {
    const input = structuredClone(sample)
    input.data[0][0] = invalid
    assert.throws(()=>calculate(input,sunday))
  }
})

test('GET público fijo, sin credenciales, sin redirecciones y con timeout',async t=>{
  const stub = t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,candlesURL)
    assert.equal(new URL(url).origin,'https://api.bitget.com')
    assert.equal(options.credentials,'omit')
    assert.equal(options.redirect,'error')
    assert.equal(options.cache,'no-store')
    assert.equal(options.method,'GET')
    assert.ok(options.signal instanceof AbortSignal)
    return Response.json(sample)
  })
  assert.deepEqual(await download(),sample)
  stub.mock.mockImplementation(async()=>new Response(null,{status:429,headers:{'Retry-After':'60'}}))
  await assert.rejects(download(),e=>e instanceof HttpError && e.retryAfter==='60')
})
