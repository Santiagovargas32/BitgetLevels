import { inspect, type LiveChart, type Subscription } from './detect.ts'
import { Level, validPrice } from './level.ts'

const level = new Level(price => inspect(price).target)
let observed: LiveChart | undefined
const subscriptions: Subscription[] = []
let wanted: string | null = null

function observe(chart?: LiveChart) {
  if (chart === observed) return
  for (const event of subscriptions.splice(0)) {
    try { event.unsubscribe(level, sync) } catch { /* marco destruido */ }
  }
  observed = chart
  if (!chart) return
  for (const key of ['onSymbolChanged','onIntervalChanged','onVisibleRangeChanged'] as const) {
    try {
      const event = chart[key]()
      event.subscribe(level, sync)
      subscriptions.push(event)
    } catch { /* queda la comprobación periódica */ }
  }
}

function sync() {
  const { info, live, target } = inspect(Number(wanted))
  observe(live)
  void level.request(wanted)
  document.dispatchEvent(new CustomEvent('bl:status', {
    detail: JSON.stringify({ ...info, ready: Boolean(target), status: level.status })
  }))
}

document.addEventListener('bl:request', event => {
  const raw: unknown = (event as CustomEvent).detail
  if (raw !== null && !validPrice(raw)) return
  wanted = raw
  sync()
})
setInterval(sync, 500)
window.addEventListener('pagehide', () => {
  observe()
  void level.request(null)
})
sync()
