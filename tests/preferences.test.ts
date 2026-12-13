import test from 'node:test'
import assert from 'node:assert/strict'
import { applyChange } from '../src/preferences.ts'
import { scope, defaults, drawings, initialStyle, readValues, validPreferences, visible, rules } from '../src/model.ts'

const add = {type:'add', name:'Manual', price:'47800.1', style:initialStyle} as const
const market = (price = '47800.1', period = '2026-12-07') => {
  const now = Date.parse(period) + 86400000
  return readValues({ ...scope, version:2, revision:1, calculatedAt:now, requestTime:now, values:{MH:{price,period}} },now)
}

test('lunes nuevo, misma regla y preferencias independientes de la caché y del interruptor general', () => {
  let p = defaults()
  assert.deepEqual(drawings(p,readValues(undefined)),[])
  p = applyChange(p,p,add)
  p = applyChange(p,p,{type:'style',ids:['MH'],style:{color:'#112233',stroke:2}})
  p = applyChange(p,p,{type:'eye',id:'MH'})
  const next = market('48000.3','2026-12-14')
  for (const m of [market(), next]) assert.deepEqual(drawings(p,m,m.calculatedAt).map(l=>l.name),['Manual'])
  for (const group of ['auto','all'] as const) {
    for (let i=0;i<2;i++) p = applyChange(p,p,{type:'toggle',group})
    assert.deepEqual(p.hidden,[...defaults().hidden,'MH'])
  }
  p = applyChange(p,p,{type:'style',ids:p.lines.map(l=>l.id),style:{width:4}})
  p = applyChange(p,p,{type:'eye',id:'MH'})
  const [mh,manual] = drawings(p,next,next.calculatedAt)
  assert.equal(mh.id,'MH')
  assert.equal(mh.price,'48000.3')
  assert.deepEqual(mh.style,{color:'#112233',stroke:2,width:4})
  assert.equal(manual.price,add.price)
  assert.deepEqual(manual.style,{...initialStyle,width:4})
  assert.equal(drawings(p,market('2.34')).length,1)
  assert.equal(drawings(p,market('1','2026-02-31')).length,1)
})

test('dos pestañas fusionan campos independientes, detectan conflicto y no resucitan borrados', () => {
  const base = applyChange(defaults(),defaults(),add)
  const id = base.lines.at(-1).id
  const p = applyChange(base,base,{type:'edit',id,name:'A',style:{width:1}})
  const changed = applyChange(p,base,{type:'edit',id,price:'1',style:{color:'#ffff00'}})
  const row = changed.lines.at(-1)
  assert.equal(row.name,'A')
  assert.equal(row.price,'1')
  assert.equal(row.style.color,'#ffff00')
  assert.equal(row.style.width,1)
  assert.throws(()=>applyChange(changed,base,{type:'edit',id,name:'B',style:{}}))
  assert.throws(()=>applyChange(changed,base,{type:'style',ids:[id],style:{width:2}}))
  assert.throws(()=>applyChange(changed,base,{type:'remove',ids:[id]}))
  const removed = applyChange(changed,changed,{type:'remove',ids:[id]})
  assert.throws(()=>applyChange(removed,base,{type:'eye',id}))
  assert.throws(()=>applyChange(removed,removed,{type:'remove',ids:['MH']}))
})

test('preferencias corruptas, nombres largos y estilos fuera de límites', () => {
  const p = applyChange(defaults(),defaults(),{...add,name:'L'.repeat(64)})
  assert.ok(validPreferences(p))
  assert.ok(visible(p,p.lines[0]))
  assert.deepEqual(p.lines.slice(0,-1).map(l=>l.id),rules)
  for(const change of [{lines:null},{revision:-1},{version:2},{hidden:['missing']},{enabled:1},
    {lines:[...p.lines,p.lines[0]]},{defaults:{...initialStyle,width:0}},{defaults:{...initialStyle,color:'red'}}])
    assert.equal(validPreferences({...p,...change}),false)
  for(const name of [' ','\n','L'.repeat(65)]) assert.throws(()=>applyChange(p,p,{...add,name}))
})
