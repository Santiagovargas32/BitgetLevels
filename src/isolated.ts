import { day, midnight } from './calendar.ts'
import { defaults, drawings, marketKey, prefsKey, readValues, validPreferences } from './model.ts'
import { status, type Request, type Status } from './protocol.ts'

let last: Status | undefined
let received = -Infinity
let current: Request = { version: 1, seq: 0, lines: [] }
let seq = 0

document.addEventListener('bl:status', event => {
  const packet = status((event as CustomEvent).detail, current)
  if (!packet) return
  last = packet
  received = performance.now()
})

async function restore() {
  const ticket = ++seq
  const data = await chrome.storage.local.get([prefsKey,marketKey]).catch(() => ({} as Record<string,unknown>))
  if (ticket !== seq) return
  const p = data[prefsKey] === undefined ? defaults() : data[prefsKey]
  const lines = validPreferences(p) ? drawings(p,readValues(data[marketKey])) : []
  current = { version: 1, seq, lines }
  last = undefined
  document.dispatchEvent(new CustomEvent('bl:request', { detail: JSON.stringify(current) }))
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message !== 'status') return
  reply(performance.now() - received < 2500 ? last : null)
})
chrome.storage.local.onChanged.addListener(changes => {
  if (prefsKey in changes || marketKey in changes) void restore()
})
let timer: number
function resume(event?: Event) {
  if (event && !event.isTrusted) return
  void restore()
  clearTimeout(timer)
  const now = Date.now()
  timer = window.setTimeout(resume,midnight(now) + day - now)
  if (document.visibilityState === 'visible')
    void chrome.runtime.sendMessage('resume').catch(() => {})
}
window.addEventListener('pageshow',resume)
document.addEventListener('visibilitychange',resume)
resume()
