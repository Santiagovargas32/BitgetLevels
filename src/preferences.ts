import { type Group, type Preferences, type Style, maxManual, validPreferences } from './model.ts'

export type Change =
  | { type: 'add'; name: string; price: string; style: Style }
  | { type: 'edit'; id: string; name?: string; price?: string; style: Partial<Style> }
  | { type: 'style'; ids: string[]; style: Partial<Style> }
  | { type: 'defaults'; style: Partial<Style> }
  | { type: 'remove'; ids: string[] }
  | { type: 'eye'; id: string }
  | { type: 'toggle'; group: Group | 'all' }

function conflict(): never {
  throw Error('Otra pestaña cambió este campo. Cancela y revisa la versión actual.')
}

function patchStyle(now: Style, base: Style, delta: Partial<Style>) {
  for (const key of ['color','stroke','width'] as const) {
    if (key in delta && now[key] !== base[key] && now[key] !== delta[key]) conflict()
  }
  Object.assign(now, delta)
}

// The worker serializes mutations. Editors keep their original snapshot, so
// independent changes merge and a stale editor cannot resurrect deleted IDs.
export function applyChange(current: Preferences, base: Preferences, op: Change): Preferences {
  const p = structuredClone(current)
  function pair(id: string) {
    const now = p.lines.find(l => l.id === id)
    const was = base.lines.find(l => l.id === id)
    if (!now || !was) return conflict()
    return { now, was }
  }
  switch (op.type) {
    case 'add':
      if (p.lines.filter(l => l.kind === 'manual').length >= maxManual)
        throw Error('Límite de ' + maxManual + ' manuales por contrato.')
      p.lines.push({ kind: 'manual', id: 'm-' + crypto.randomUUID(), name: op.name, price: op.price, style: op.style })
      break
    case 'edit': {
      const { now, was } = pair(op.id)
      if (now.kind === 'manual' && was.kind === 'manual') {
        if (op.name !== undefined) {
          if (now.name !== was.name && now.name !== op.name) conflict()
          now.name = op.name
        }
        if (op.price !== undefined) {
          if (now.price !== was.price && now.price !== op.price) conflict()
          now.price = op.price
        }
      }
      patchStyle(now.style, was.style, op.style)
      break
    }
    case 'style':
      for (const id of op.ids) {
        const { now, was } = pair(id)
        patchStyle(now.style, was.style, op.style)
      }
      break
    case 'defaults':
      patchStyle(p.defaults, base.defaults, op.style)
      break
    case 'eye':
      pair(op.id)
      if (p.hidden.includes(op.id) !== base.hidden.includes(op.id)) conflict()
      if (p.hidden.includes(op.id)) p.hidden = p.hidden.filter(id => id !== op.id)
      else p.hidden.push(op.id)
      break
    case 'toggle':
      if (op.group === 'all') p.enabled = !base.enabled
      else p.groups[op.group] = !base.groups[op.group]
      break
    case 'remove':
      for (const id of op.ids) {
        const { now, was } = pair(id)
        if (now.kind !== 'manual' || JSON.stringify(now) !== JSON.stringify(was)) conflict()
      }
      p.hidden = p.hidden.filter(id => !op.ids.includes(id))
      p.lines = p.lines.filter(l => !op.ids.includes(l.id))
      break
    default: throw Error('Cambio desconocido.')
  }
  p.revision++
  if (!validPreferences(p)) throw Error('Revisa el nombre, precio o estilo.')
  return p
}
