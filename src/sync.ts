import { day, midnight } from './calendar.ts'
import { calculate } from './candles.ts'
import { HttpError } from './client.ts'
import { readValues, record, revision, rules, marketKey, type Values } from './model.ts'

export const permission = { origins:['https://api.bitget.com/*'] }
export const autoKey = marketKey + ':automatic'
export const syncKey = marketKey + ':sync'
export const alarmName = 'levels-utc'
const margin = 30_000
const delays = [60_000, 180_000]

export type SyncState = {
  lastSuccess: number; pending: boolean; error: string
  attempted: number; failures: number; retryAt: number; blockedUntil: number
}

export function readSync(raw: unknown): SyncState {
  if (record(raw) && typeof raw.pending === 'boolean' && typeof raw.error === 'string' &&
      ['lastSuccess','attempted','failures','retryAt','blockedUntil'].every(k => revision(raw[k]) && raw[k] < 8.64e15))
    return raw as SyncState
  return { lastSuccess:0, pending:false, error:'', attempted:0, failures:0, retryAt:0, blockedUntil:0 }
}

type Snapshot = { automatic: boolean; state: SyncState; cache: Values }
type Services = {
  clock: () => number
  read: () => Promise<Record<string,unknown>>
  save: (data: Record<string,unknown>) => Promise<void>
  allowed: () => Promise<boolean>
  schedule: (when: number | null) => Promise<void>
  download: () => Promise<unknown>
}

function retryLimit(error: unknown, now: number) {
  if (!(error instanceof HttpError) || !error.retryAfter) return 0
  const value = error.retryAfter
  const time = /^\d+$/.test(value) ? now + Number(value)*1000 : Date.parse(value)
  return Number.isSafeInteger(time) && time > now && time < 8.64e15 ? time : 0
}

function reason(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError') return 'Tiempo de espera agotado.'
  if (error instanceof SyntaxError) return 'Respuesta ilegible de Bitget.'
  if (error instanceof TypeError || !(error instanceof Error)) return 'Sin conexión con Bitget.'
  return error.message
}

// Only the market coordinator waits for HTTP. Preferences have their own queue.
export class Market {
  private services: Services
  private flight?: Promise<void> | undefined
  private generation = 0

  constructor(services: Services) { this.services = services }

  private async snapshot(): Promise<Snapshot> {
    const data = await this.services.read()
    return { automatic:data[autoKey] === true, state:readSync(data[syncKey]),
      cache:readValues(data[marketKey],this.services.clock()) }
  }

  async automatic(enabled: boolean) {
    if (enabled && !await this.services.allowed()) throw Error('Falta el permiso de mercado.')
    await this.services.save({[autoKey]:enabled})
    await this.check()
  }

  async revoke() {
    this.generation++
    await this.automatic(false)
  }

  // Rebuild one-shot alarm from persisted state, including after a missed wake.
  async check() {
    const { automatic, state, cache } = await this.snapshot()
    if (state.pending && !this.flight) {
      state.pending = false
      state.error = 'Descarga interrumpida.'
      await this.services.save({[syncKey]:state})
    }
    if (!automatic || !await this.services.allowed()) {
      await this.services.schedule(null)
      return
    }
    const now = this.services.clock(), today = midnight(now)
    const next = today + day + margin
    const failed = midnight(state.attempted) === today && state.failures > 0
    const due = failed ? state.retryAt || next :
      rules.every(id => cache.values[id]) ? next : today + margin
    const when = Math.max(due,state.blockedUntil)
    if (when > now) return this.services.schedule(when)
    if (this.flight) return this.services.schedule(now + margin)
    await this.refresh(false)
  }

  refresh(manual = true) {
    if (!this.flight) {
      this.flight = this.attempt(manual).finally(() => { this.flight = undefined })
    }
    return this.flight
  }

  private async attempt(manual: boolean) {
    const s = this.services, generation = this.generation
    const { automatic, state, cache } = await this.snapshot()
    if (!manual && !automatic) return
    if (!await s.allowed()) throw Error('Falta el permiso de mercado.')
    const start = s.clock()
    if (start < state.blockedUntil) throw Error('Bitget pide esperar hasta ' +
      new Date(state.blockedUntil).toISOString().slice(0,19).replace('T',' ') + ' UTC.')
    if (manual || midnight(state.attempted) !== midnight(start)) state.failures = 0
    state.pending = true
    state.attempted = start
    state.error = ''
    await s.save({[syncKey]:state})
    let update: Values | undefined
    try {
      const payload = await s.download()
      const current = await this.snapshot()
      const allowed = await s.allowed()
      const now = s.clock()
      if (generation !== this.generation || !allowed) throw Error('Permiso retirado.')
      if (midnight(now) !== midnight(start) || current.cache.revision !== cache.revision)
        throw Error('Cambió el día o la revisión. Actualiza de nuevo.')
      const { result, missing } = calculate(payload,now)
      if (result.requestTime < cache.requestTime) throw Error('Respuesta anterior a la caché.')
      if (missing.length < rules.length) {
        update = { ...result, revision:cache.revision+1, values:{ ...current.cache.values, ...result.values } }
      }
      if (missing.length) throw Error('Faltan velas para ' + missing.join(', ') + '.')
      state.lastSuccess = now
      state.failures = state.retryAt = state.blockedUntil = 0
    } catch (error) {
      const now = s.clock()
      state.error = reason(error)
      state.blockedUntil = retryLimit(error,now)
      const delay = delays[state.failures++]
      state.retryAt = delay ? Math.max(now+delay,state.blockedUntil) : 0
    }
    state.pending = false
    await s.save({[syncKey]:state, ...(update && {[marketKey]:update})})
    await this.check()
  }
}
