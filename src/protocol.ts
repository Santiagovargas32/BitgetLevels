import { type Drawing, limit, record, revision, scope, validId, validName, validPrice, validStyle } from './model.ts'

const states = ['Creando…','Sincronizada','Fuera de rango','Suspendida','Estilo incompatible','Error de API'] as const
export type State = typeof states[number]
type Packet = { version: 1; seq: number }
export type Request = Packet & { lines: Drawing[] }
export type Status = Packet & {
  method: string; symbol: string; interval: string; reason: string; ready: boolean
  states: { id: string; state: State }[]
  cleanup: boolean
}

function decode(raw: unknown, max: number) {
  if (typeof raw !== 'string' || raw.length > max) return
  try {
    const v: unknown = JSON.parse(raw)
    if (record(v) && v.version === 1 && revision(v.seq)) return v
  } catch { /* The page can forge events. */ }
}

export function request(raw: unknown): Request | undefined {
  const v = decode(raw, 65536)
  if (!v || !Array.isArray(v.lines) || v.lines.length > limit) return
  const ids = new Set()
  for (const l of v.lines) {
    if (!record(l) || !validId(l.id,l.kind) || ids.has(l.id) || !validPrice(l.price) ||
        (l.kind === 'auto' && (typeof l.period !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(l.period))) ||
        !validName(l.name) || !validStyle(l.style) || l.market !== scope.market ||
        l.contract !== scope.contract || l.source !== scope.source) return
    ids.add(l.id)
  }
  return v as Request
}

export function status(raw: unknown, current: Request): Status | undefined {
  const v = decode(raw, 16384)
  if (!v || v.seq !== current.seq || typeof v.ready !== 'boolean' || typeof v.cleanup !== 'boolean' ||
      ![v.method,v.symbol,v.interval,v.reason].every(s => typeof s === 'string' && s.length <= 120) ||
      !Array.isArray(v.states) || v.states.length !== current.lines.length) return
  const ids = new Set(current.lines.map(l => l.id))
  for (const s of v.states) {
    if (!record(s) || typeof s.id !== 'string' || !ids.delete(s.id) || !states.some(state => state === s.state)) return
  }
  return v as Status
}
