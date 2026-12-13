export const scope = { market: 'USDT-FUTURES', contract: 'BTCUSDT', source: 'LAST' } as const
const prefix = Object.values(scope).join(':')
export const prefsKey = prefix + ':preferences'
export const marketKey = prefix + ':values'
export const rules = ['PDH','PDL','MH','ML','MEQ','DO','WO','PWH','PWL'] as const
export type Rule = typeof rules[number]
export const maxManual = 64
export const limit = maxManual + rules.length
export type Style = { color: string; width: 1 | 2 | 3 | 4; stroke: 0 | 1 | 2 }
export const initialStyle: Style = { color: '#e82ca1', width: 2, stroke: 0 }
type Manual = { kind: 'manual'; id: string; name: string; price: string }
type Automatic = { kind: 'auto'; id: Rule }
export type Group = 'manual' | 'auto'
export type Definition = (Manual | Automatic) & { style: Style }
export type Preferences = {
  version: 1
  revision: number
  defaults: Style
  lines: Definition[]
  enabled: boolean
  groups: Record<Group, boolean>
  hidden: string[]
}
// EX-4 supplies the confirmed period and the tick-aligned drawing price.
export type Values = { version: 1; revision: number; values: Partial<Record<Rule, { period: string; price: string }>> }
export type Drawing = typeof scope & {
  id: string; name: string; kind: Group; price: string; style: Style
}

export function defaults(): Preferences {
  return { version: 1, revision: 0, defaults: { ...initialStyle }, enabled: true,
    groups: { manual: true, auto: true }, hidden: [],
    lines: rules.map(id => ({ id, kind: 'auto', style: { ...initialStyle } })) }
}

export function validPrice(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,9}(\.\d)?$/.test(value) && Number(value) > 0
}

export function validName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && !!value.trim() &&
    !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value)
}

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function validStyle(s: unknown): s is Style {
  return record(s) && typeof s.color === 'string' && /^#[\da-f]{6}$/i.test(s.color) &&
    [1,2,3,4].some(n => n === s.width) && [0,1,2].some(n => n === s.stroke)
}

export function validId(id: unknown, kind: unknown) {
  return typeof id === 'string' && (kind === 'manual' ? /^m-[a-zA-Z0-9-]{1,40}$/.test(id) :
    kind === 'auto' && rules.some(rule => rule === id))
}

export function revision(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}

export function validPreferences(p: unknown): p is Preferences {
  if (!record(p) || p.version !== 1 || !revision(p.revision) || !validStyle(p.defaults) ||
      typeof p.enabled !== 'boolean' || !record(p.groups) ||
      typeof p.groups.auto !== 'boolean' || typeof p.groups.manual !== 'boolean' ||
      !Array.isArray(p.lines) || p.lines.length > limit || !Array.isArray(p.hidden)) return false
  const ids = new Set<string>()
  for (const l of p.lines) {
    if (!record(l) || typeof l.id !== 'string' || !validId(l.id, l.kind) || ids.has(l.id) ||
        !validStyle(l.style) || (l.kind === 'manual' && (!validPrice(l.price) || !validName(l.name)))) return false
    ids.add(l.id)
  }
  return rules.every(id => ids.has(id)) && new Set(p.hidden).size === p.hidden.length &&
    p.hidden.every(id => ids.has(id))
}

export function readValues(raw: unknown): Values {
  const values: Values['values'] = {}
  if (!record(raw) || raw.version !== 1 || !revision(raw.revision) || !record(raw.values))
    return { version: 1, revision: 0, values }
  for (const rule of rules) {
    const v = raw.values[rule]
    if (record(v) && validPrice(v.price) && typeof v.period === 'string' && /^\d{4}-\d\d-\d\d$/.test(v.period)
        && Number.isFinite(Date.parse(v.period)) && new Date(v.period).toISOString().startsWith(v.period))
      values[rule] = { price: v.price, period: v.period }
  }
  return { version: 1, revision: raw.revision, values }
}

export const nameOf = (l: Definition) => l.kind === 'manual' ? l.name : l.id
export const priceOf = (l: Definition, m: Values) => l.kind === 'manual' ? l.price : m.values[l.id]?.price
export const visible = (p: Preferences, l: Definition) => p.enabled && p.groups[l.kind] && !p.hidden.includes(l.id)

export function drawings(p: Preferences, m: Values): Drawing[] {
  return p.lines.flatMap(l => {
    const price = priceOf(l, m)
    if (!price || !visible(p, l)) return []
    const { color, width, stroke } = l.style
    return [{ ...scope, id: l.id, kind: l.kind, name: nameOf(l), price, style: { color, width, stroke } }]
  })
}
