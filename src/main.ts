import { inspect, type LiveChart, type Subscription } from './detect.ts'
import { Levels } from './level.ts'
import { request, type Status } from './protocol.ts'

const levels = new Levels(schedule)
let observed: LiveChart | undefined
const subscriptions: Subscription[] = []
let active = true
let scheduled = false

function observe(chart?: LiveChart) {
  if (chart === observed) return
  for (const event of subscriptions.splice(0)) {
    try { event.unsubscribe(levels, schedule) } catch { /* marco destruido */ }
  }
  observed = chart
  if (!chart) return
  for (const key of ['onSymbolChanged','onIntervalChanged','onVisibleRangeChanged'] as const) {
    try {
      const event = chart[key]()
      event.subscribe(levels, schedule)
      subscriptions.push(event)
    } catch { /* queda la comprobación periódica */ }
  }
}

function schedule() {
  if (scheduled || !active) return
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    if (!active) return
    const { info, live, target } = inspect()
    observe(live)
    const status: Status = { version: 1, ...info, ready: Boolean(target), ...levels.sync(target) }
    document.dispatchEvent(new CustomEvent('bl:status', { detail: JSON.stringify(status) }))
  })
}

document.addEventListener('bl:request', event => {
  const packet = request((event as CustomEvent).detail)
  if (!packet) return
  levels.request(packet.seq, packet.lines)
  schedule()
})
setInterval(schedule, 500)
window.addEventListener('pagehide', () => {
  active = false
  observe()
  levels.sync(null)
})
window.addEventListener('pageshow', () => { active = true; schedule() })
schedule()
