export type Point = { price: number; time: number }
export interface Shape {
  getPoints(): Point[]
  setPoints(points: Point[]): void
  getProperties(): { text: string; showPrice: boolean; showLabel?: boolean }
  isSavingEnabled(): boolean
  isUserEditEnabled(): boolean
  isSelectionEnabled(): boolean
}

export interface Chart {
  getAllShapes(): { id: string; name: string }[]
  createShape(point: Point, config: typeof options): Promise<string> | string
  getShapeById(id: string): Shape
  removeEntity(id: string, options: { disableUndo: boolean }): void
}

const options = {
  shape: 'horizontal_line', text: 'EX-TEST', lock: true, disableSave: true,
  disableSelection: true, disableUndo: true,
  overrides: { showLabel: true, showPrice: true, linecolor: '#e82ca1', textcolor: '#e82ca1', linewidth: 2 }
}

// BTCUSDT only. Refuse changes in tick specification until revalidated.
export function validPrice(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,9}(\.\d)?$/.test(value) && Number(value) > 0
}

export interface Target {
  chart: Chart
  frame: object
  time: number
  inRange: boolean
}

type Owned = { chart: Chart; frame: object; id: string; shape: Shape }

// getAllShapes only lists the active symbol. A hidden BTC drawing can
// still be addressed and deleted by ID while ETH is on screen.
function stillOwned(o: Owned): boolean {
  try {
    return o.chart.getShapeById(o.id) === o.shape
  } catch (error) {
    if (o.chart.getAllShapes().some(s => s.id === o.id)) throw error
    return false
  }
}

export class Level {
  private owned?: Owned | undefined
  private busy = false
  private pending = false
  private price: string | null = null
  status = 'Sin línea'

  private readonly detect: (price: number) => Target | null

  constructor(detect: (price: number) => Target | null) { this.detect = detect }

  request(value: string | null) {
    if (value !== null && !validPrice(value)) return
    this.price = value
    return this.refresh()
  }

  private remove() {
    const o = this.owned
    if (!o) return
    if (stillOwned(o)) {
      o.chart.removeEntity(o.id, { disableUndo: true })
      if (stillOwned(o)) throw Error()
    }
    this.owned = undefined
  }

  private async reconcile() {
    const price = Number(this.price)
    const target = price ? this.detect(price) : null
    if (!target || target.chart !== this.owned?.chart || target.frame !== this.owned.frame) this.remove()
    if (!target) {
      this.status = price ? 'Suspendida' : 'Sin línea'
      return
    }

    const { chart, frame, time } = target
    if (this.owned && !stillOwned(this.owned)) this.owned = undefined
    if (!this.owned) {
      const before = chart.getAllShapes()
      this.status = 'Creando…'
      const id = await chart.createShape({ time, price }, options)
      if (!id || before.some(s => s.id === id)) throw Error()
      this.owned = { chart, frame, id, shape: chart.getShapeById(id) }
      const current = this.detect(Number(this.price))
      if (current?.chart !== chart || current.frame !== frame || !this.price) {
        this.remove()
        this.status = this.price ? 'Suspendida' : 'Sin línea'
        return
      }
    }

    const { shape, id } = this.owned
    if (chart.getShapeById(id) !== shape) {
      this.owned = undefined
      throw Error()
    }
    const props = shape.getProperties()
    const point = shape.getPoints()[0]
    // TT 31 renders text without returning showLabel. TT 29 reports it explicitly.
    if (!point || props.text !== options.text || !props.showPrice || props.showLabel === false ||
        shape.isSavingEnabled() || shape.isUserEditEnabled() || shape.isSelectionEnabled()) {
      this.remove()
      throw Error()
    }
    if (point.price !== price) shape.setPoints([{ ...point, price }])
    if (shape.getPoints()[0]?.price !== price) {
      this.remove()
      throw Error()
    }
    this.status = target.inRange ? 'Sincronizada' : 'Fuera de rango'
  }

  async refresh() {
    if (this.busy) {
      this.pending = true
      return
    }
    this.busy = true
    try {
      do {
        this.pending = false
        await this.reconcile()
      } while (this.pending)
    } catch {
      this.status = 'Error de API · comprobar gráfico'
    } finally {
      this.busy = false
    }
  }
}
