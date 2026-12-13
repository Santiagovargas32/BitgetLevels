import type { Chart, Target } from './level.ts'

interface Feed {
  name: string; description: string; type: string; exchange: string
  minmov: string | number; pricescale: number
}
export interface LiveChart extends Chart {
  symbol(): string
  symbolExt(): Feed
  resolution(): string
  dataReady(): boolean
  getVisibleRange(): { from: number; to: number }
  getPanes(): { getMainSourcePriceScale(): { getVisiblePriceRange(): { from: number; to: number } } }[]
  onIntervalChanged(): Subscription
  onSymbolChanged(): Subscription
  onVisibleRangeChanged(): Subscription
}
export interface Subscription {
  subscribe(owner: object, callback: () => void): void
  unsubscribe(owner: object, callback: () => void): void
}
interface Widget {
  _iFrame: HTMLIFrameElement
  activeChart(): LiveChart
}

export function compatible(path: string, symbol: string, feed: Feed) {
  return /^\/futures\/usdt\/BTCUSDT\/?$/.test(path) && symbol === 'BTCUSDT' &&
    feed.name === symbol && feed.exchange === 'Bitget' && feed.type === 'futures' &&
    /^BTCUSDT perpetual last price$/i.test(feed.description) &&
    Number(feed.minmov) === 1 && feed.pricescale === 10
}

export function inspect(price: number) {
  const info = { method: 'Sin API', symbol: '—', interval: '—', reason: 'Esperando Financial Chart' }
  let live: LiveChart | undefined
  let target: Target | null = null
  try {
    if (window !== top || location.origin !== 'https://www.bitget.com' ||
        !/^\/futures\/usdt\/[A-Z0-9]+USDT\/?$/.test(location.pathname)) {
      info.reason = 'Ruta incompatible'
      return { info, live, target }
    }
    const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[title="Financial Chart"]'))
      .filter(f => f.src.startsWith('blob:https://www.bitget.com/') && f.clientWidth && f.clientHeight &&
        getComputedStyle(f).visibility === 'visible' && f.contentWindow?.location.href === f.src)
    if (frames.length !== 1) return { info, live, target }
    info.reason = 'Marco detectado · esperando API'
    const widget = (window as Window & { tvWidget?: Widget }).tvWidget
    const frame = frames[0]!
    if (widget?._iFrame !== frame) return { info, live, target }
    const c = widget.activeChart()
    if (![c.createShape,c.getAllShapes,c.getShapeById,c.removeEntity].every(fn => typeof fn === 'function'))
      return { info, live, target }
    live = c
    info.method = 'API nativa · Financial Chart'
    info.symbol = c.symbol()
    info.interval = c.resolution()
    info.reason = 'Esperando datos'
    if (!c.dataReady()) return { info, live, target }
    info.reason = 'Requiere BTCUSDT · Last Price · tick 0.1'
    if (!compatible(location.pathname, info.symbol, c.symbolExt())) return { info, live, target }
    info.reason = 'Escala sin confirmar'
    const range = c.getPanes()[0]?.getMainSourcePriceScale().getVisiblePriceRange()
    const { from, to } = c.getVisibleRange()
    if (range && Number.isFinite(range.from) && Number.isFinite(range.to) && range.to > range.from &&
        from > 0 && to > from && Number.isFinite(to)) {
      target = { chart: c, frame, time: Math.floor((from + to) / 2),
        inRange: price >= range.from && price <= range.to }
      info.reason = 'Last Price · tick 0.1'
    }
  } catch {
    info.reason = 'Acceso pendiente o API incompatible'
  }
  return { info, live, target }
}
