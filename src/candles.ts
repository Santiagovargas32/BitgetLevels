import { day, midnight, periods } from './calendar.ts'
import { record, revision, rules, scope, validPrice, type Rule, type Values } from './model.ts'

type Bar = { open: number; high: number; low: number }

// BTCUSDT has ten ticks per USDT. Never round input prices to the grid.
export function ticks(price: string) {
  const [whole,fraction = '0'] = price.split('.')
  return Number(whole) * 10 + Number(fraction)
}
const format = (n: number) => (n / 10).toFixed(1)

function normalize(rows: unknown, now: number) {
  if (!Array.isArray(rows) || rows.length > 15) throw Error('Lote de velas inválido.')
  const bars = new Map<number,Bar>()
  const seen = new Set<number>()
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || !/^\d{13}$/.test(row[0]))
      throw Error('Timestamp de vela inválido.')
    const time = Number(row[0])
    if (time % day || time > now || seen.has(time)) throw Error('Vela duplicada, futura o sin alinear a UTC.')
    seen.add(time)
    // An invalid bar leaves a gap, never a substitute from another date.
    if (row.length !== 7 || !row.slice(1,5).every(validPrice)) continue
    const open = ticks(row[1]), high = ticks(row[2]), low = ticks(row[3]), close = ticks(row[4])
    if (low <= Math.min(open,close) && high >= Math.max(open,close))
      bars.set(time,{open,high,low})
  }
  return new Map([...bars].sort(([a],[b]) => a-b))
}

export function calculate(payload: unknown, now: number) {
  if (!record(payload) || payload.code !== '00000') {
    const code = record(payload) && typeof payload.code === 'string' && /^\d{5}$/.test(payload.code) ? payload.code : 'desconocido'
    throw Error('Error de Bitget (' + code + ').')
  }
  if (!revision(payload.requestTime) || midnight(payload.requestTime) !== midnight(now))
    throw Error('Fecha de Bitget fuera del día UTC actual.')
  const bars = normalize(payload.data,now)
  const period = periods(now)
  const values: Values['values'] = {}
  function set(id: Rule, n: number) {
    // At half a tick keep the exact midpoint, draw the higher adjacent tick.
    const price = format(Math.ceil(n))
    if (validPrice(price)) values[id] = { period:period[id], price,
      ...(!Number.isInteger(n) && { exact:(n / 10).toFixed(2) }) }
  }
  for (const id of ['DO','WO'] as const) {
    const bar = bars.get(Date.parse(period[id]))
    if (bar) set(id,bar.open)
  }
  const yesterday = bars.get(Date.parse(period.PDH))
  if (yesterday) {
    set('PDH',yesterday.high)
    set('PDL',yesterday.low)
  }
  const monday = bars.get(Date.parse(period.MH))
  if (monday) {
    set('MH',monday.high)
    set('ML',monday.low)
    set('MEQ',(monday.high + monday.low) / 2)
  }
  const start = Date.parse(period.PWH)
  const week = Array.from({length:7},(_,i) => bars.get(start + i * day))
  if (week.every((bar): bar is Bar => !!bar)) {
    set('PWH',Math.max(...week.map(bar => bar.high)))
    set('PWL',Math.min(...week.map(bar => bar.low)))
  }
  const result: Values = { ...scope, version:2, revision:0, requestTime:payload.requestTime, calculatedAt:now, values }
  return { result, missing:rules.filter(id => !values[id]) }
}

export function mondayRange({ values }: Values) {
  if (values.MH && values.ML && values.MH.period === values.ML.period)
    return format(ticks(values.MH.price) - ticks(values.ML.price))
}
