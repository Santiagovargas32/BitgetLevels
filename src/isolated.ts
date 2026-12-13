import { validPrice } from './level.ts'

let last: unknown
let received = -Infinity
document.addEventListener('bl:status', event => {
  const raw: unknown = (event as CustomEvent).detail
  if (typeof raw !== 'string' || raw.length > 512) return
  try {
    last = JSON.parse(raw)
    received = performance.now()
  } catch { /* ignore malformed page events */ }
})

async function restore() {
  const price: unknown = await chrome.runtime.sendMessage('read')
  if (price === null || validPrice(price)) {
    document.dispatchEvent(new CustomEvent('bl:request', { detail: price }))
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  if (message === 'refresh') {
    void restore().then(() => reply(true))
    return true
  }
  if (message === 'status') reply(performance.now() - received < 2500 ? last : null)
})
window.addEventListener('pageshow', () => { void restore() })
void restore()
