import type { Chart, Target } from './level.ts'

interface Feed {
  name: string; description: string; type: string; exchange: string
  minmov: string | number; pricescale: number; ticker?: string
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
interface ChartApi {
  activeChart(): LiveChart
}

const origin = 'https://www.bitget.com'
const route = /^\/(futures|trade-swap)\/usdt\/([A-Z0-9]+USDT)\/?$/

export function compatible(path: string, symbol: string, feed: Feed) {
  const match = route.exec(path)
  if (match?.[2] !== 'BTCUSDT') return false
  const id = match[1] === 'trade-swap' ? 'FUTURES:BTCUSDT_UMCBL' : 'BTCUSDT'
  return symbol === id && (id === 'BTCUSDT' || feed.ticker === id) &&
    feed.name === 'BTCUSDT' && feed.exchange === 'Bitget' && feed.type === 'futures' &&
    /^BTCUSDT perpetual last price$/i.test(feed.description) &&
    Number(feed.minmov) === 1 && feed.pricescale === 10
}

function chartApi(frame: HTMLIFrameElement, swap: boolean): ChartApi | undefined {
  const child = frame.contentWindow as (Window & { tradingViewApi?: ChartApi }) | null
  if (!child || !frame.contentDocument) return
  if (swap) {
    // TT 31 writes the parent URL into the same-origin chart document.
    const src = new URL(frame.src)
    if (src.origin !== origin || src.pathname !== '/cdnstatic/charting_library/sameorigin.html' ||
        child.location.origin !== origin || route.exec(child.location.pathname)?.[1] !== 'trade-swap') return
    return child.tradingViewApi
  }
  const widget = (window as Window & { tvWidget?: ChartApi & { _iFrame: HTMLIFrameElement } }).tvWidget
  if (frame.src.startsWith('blob:' + origin + '/') && child.location.href === frame.src &&
      widget?._iFrame === frame) return widget
}

export function inspect(price: number) {
  const info = { method: 'Sin API', symbol: '—', interval: '—', reason: 'Esperando Financial Chart' }
  let live: LiveChart | undefined
  let target: Target | null = null
  try {
    const match = route.exec(location.pathname)
    if (window !== top || location.origin !== origin || !match) {
      info.reason = 'Ruta incompatible'
      return { info, live, target }
    }
    const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[title="Financial Chart"]'))
      .filter(f => f.clientWidth && f.clientHeight && getComputedStyle(f).visibility === 'visible')
    if (frames.length !== 1) return { info, live, target }
    info.reason = 'Marco detectado · esperando API'
    const frame = frames[0]!
    const widget = chartApi(frame, match[1] === 'trade-swap')
    if (!widget) return { info, live, target }
    const c = widget.activeChart()
    if (![c.createShape,c.getAllShapes,c.getShapeById,c.removeEntity].every(fn => typeof fn === 'function'))
      return { info, live, target }
    live = c
    info.method = 'API nativa · Financial Chart'
    const symbol = c.symbol()
    info.symbol = symbol
    info.interval = c.resolution()
    info.reason = 'Esperando datos'
    if (!c.dataReady()) return { info, live, target }
    info.reason = 'Requiere BTCUSDT · Last Price · tick 0.1'
    const feed = c.symbolExt()
    info.symbol = feed.name
    if (!compatible(location.pathname, symbol, feed)) return { info, live, target }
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
