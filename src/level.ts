import { periods } from './calendar.ts'
import type { Drawing, Rule } from './model.ts'
import type { State } from './protocol.ts'

export type Point = { price: number; time: number }
type Properties = {
  text: string; showPrice: boolean; vertLabelsAlign: 'top' | 'middle' | 'bottom'; linecolor: string; textcolor: string; linewidth: number; linestyle: number
}
export interface Shape {
  getPoints(): Point[]
  setPoints(points: Point[]): void
  getProperties(): Properties & { showPrice: boolean; showLabel?: boolean }
  setProperties?(values: Properties): void
  isSavingEnabled(): boolean
  isUserEditEnabled(): boolean
  isSelectionEnabled(): boolean
}

export interface Chart {
  getAllShapes(): { id: string; name: string }[]
  createShape(point: Point, config: ReturnType<typeof options>): Promise<string> | string
  getShapeById(id: string): Shape
  removeEntity(id: string, options: { disableUndo: boolean }): void | Promise<void>
}

function properties(l: Drawing): Properties {
  return { text: l.name, showPrice:!!l.name,
    vertLabelsAlign:l.kind === 'auto' ? (l.id.endsWith('L') ? 'top' : 'bottom') : 'middle',
    linecolor: l.style.color, textcolor: l.style.color,
    linewidth: l.style.width, linestyle: l.style.stroke }
}

function options(l: Drawing) {
  const { text, ...style } = properties(l)
  return { shape: 'horizontal_line', text, lock: true, disableSave: true,
    disableSelection: true, disableUndo: true, overrides: { showLabel: true, ...style } }
}

export interface Target {
  chart: Chart
  frame: object
  time: number
  range: { from: number; to: number }
}

type Owned = { chart: Chart; frame: object; id: string; shape: Shape }

// A BTC drawing can remain addressable while absent from ETH's inventory.
function stillOwned(o: Owned): boolean {
  try {
    return o.chart.getShapeById(o.id) === o.shape
  } catch (error) {
    if (o.chart.getAllShapes().some(s => s.id === o.id)) throw error
    return false
  }
}

function matches(s: Shape, want: Properties) {
  const p = s.getProperties()
  return p.showPrice === want.showPrice && p.vertLabelsAlign === want.vertLabelsAlign && p.text === want.text && p.linewidth === want.linewidth && p.linestyle === want.linestyle &&
    p.linecolor?.toLowerCase() === want.linecolor.toLowerCase() &&
    p.textcolor?.toLowerCase() === want.textcolor.toLowerCase()
}

function locked(s: Shape) {
  const p = s.getProperties()
  return p.showLabel !== false && !s.isSavingEnabled() &&
    !s.isUserEditEnabled() && !s.isSelectionEnabled()
}

class Slot {
  owned?: Owned | undefined
  pending?: Promise<void> | undefined
  state: State = 'Suspendida'
  private generation = 0
  private active = false
  private chart: Chart | undefined
  private frame: object | undefined
  private incompatible = ''
  private fresh = ''

  sync(line: Drawing | undefined, target: Target | null, wake: () => void) {
    if (target?.chart !== this.chart || target?.frame !== this.frame || !!line !== this.active) {
      this.active = !!line
      this.generation++
      this.chart = target?.chart
      this.frame = target?.frame
      this.incompatible = ''
    }
    if ((!target || !line) && this.state !== 'Error de API') this.state = 'Suspendida'
    if (this.pending) return
    const generation = this.generation
    const previous = this.owned
    // Each ID has its own queue. One delayed API call cannot stall other lines.
    this.pending = this.apply(line, target, generation).catch(() => {
      this.state = 'Error de API'
    }).finally(() => {
      this.pending = undefined
      if (generation !== this.generation || (this.owned !== previous && this.state !== 'Error de API')) wake()
    })
  }

  private async remove() {
    const o = this.owned
    if (!o) return
    if (stillOwned(o)) {
      await o.chart.removeEntity(o.id, { disableUndo: true })
      if (stillOwned(o)) throw Error()
    }
    this.owned = undefined
    this.fresh = ''
  }

  private async apply(line: Drawing | undefined, target: Target | null, generation: number) {
    if (this.owned && !stillOwned(this.owned)) this.owned = undefined
    if (this.owned && (!line || !target || target.chart !== this.owned.chart || target.frame !== this.owned.frame)) {
      await this.remove()
      return
    }
    if (!line || !target) return
    const { chart, frame, time, range } = target
    const price = Number(line.price)
    const want = properties(line)
    const key = JSON.stringify(want)
    if (this.incompatible === key) {
      this.state = 'Estilo incompatible'
      await this.remove()
      return
    }
    this.incompatible = ''
    if (!this.owned) {
      const before = new Set(chart.getAllShapes().map(s => s.id))
      this.state = 'Creando…'
      const id = await chart.createShape({ time, price }, options(line))
      if (!id || before.has(id)) throw Error()
      const shape = chart.getShapeById(id)
      // Refuse to claim a user drawing if the ID was recycled during creation.
      if (!shape || shape.isUserEditEnabled() || shape.isSavingEnabled()) throw Error()
      this.owned = { chart, frame, id, shape }
      this.fresh = key
      if (generation !== this.generation) await this.remove()
      return // The next shared inspection revalidates the target after await.
    }

    const o = this.owned
    const s = o.shape
    if (!locked(s)) {
      await this.remove()
      throw Error()
    }
    if (!matches(s, want)) {
      try {
        if (stillOwned(o)) s.setProperties?.(want)
      } catch { /* Older APIs may only accept creation overrides. */ }
      if (!stillOwned(o)) throw Error()
      if (!matches(s, want)) {
        if (this.fresh === key) {
          this.incompatible = key
          this.state = 'Estilo incompatible'
        } else this.state = 'Creando…'
        await this.remove()
        return
      }
    }
    this.fresh = ''
    const point = s.getPoints()[0]
    if (point && point.price !== price && stillOwned(o)) s.setPoints([{ ...point, price }])
    if (!stillOwned(o) || !locked(s) || s.getPoints()[0]?.price !== price) {
      await this.remove()
      throw Error()
    }
    this.state = price >= range.from && price <= range.to ? 'Sincronizada' : 'Fuera de rango'
  }
}

// Only the visual label is shared. Each rule still owns its shape and style.
function presentation(lines: Map<string,Drawing>, now: number) {
  const expected = periods(now)
  const result = new Map<string,Drawing>()
  const labels = new Map<number,Drawing>()
  for (const l of lines.values()) {
    if (l.kind === 'manual') {
      result.set(l.id,l)
      continue
    }
    if (l.period !== expected[l.id as Rule]) continue
    const price = Number(l.price)
    const owner = labels.get(price)
    const view = { ...l }
    if (owner) {
      owner.name += ' · ' + l.id
      view.name = ''
    } else labels.set(price,view)
    result.set(l.id,view)
  }
  return result
}

export class Levels {
  private slots = new Map<string, Slot>()
  private lines = new Map<string, Drawing>()
  private seq = -1
  private wake: () => void

  constructor(wake: () => void) { this.wake = wake }

  request(seq: number, lines: Drawing[]) {
    if (seq <= this.seq) return
    this.seq = seq
    this.lines = new Map(lines.map(l => [l.id, l]))
  }

  sync(target: Target | null) {
    // A throttled isolated timer must not keep an old line alive on resume.
    const visible = presentation(this.lines,Date.now())
    for (const id of this.lines.keys()) if (!this.slots.has(id)) this.slots.set(id, new Slot())
    for (const [id, slot] of this.slots) {
      const line = this.lines.get(id)
      if (!line && !slot.owned && !slot.pending) this.slots.delete(id)
      else slot.sync(visible.get(id),target,this.wake)
    }
    return {
      seq: this.seq,
      states: Array.from(this.lines.keys(), id => ({ id, state: this.slots.get(id)!.state })),
      cleanup: Array.from(this.slots).some(([id,s]) => !this.lines.has(id) && s.state === 'Error de API')
    }
  }

  async settled() { await Promise.all(Array.from(this.slots.values(), s => s.pending)) }
}
