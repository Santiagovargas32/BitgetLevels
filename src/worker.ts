import { defaults, initialStyle, prefsKey, validPreferences, validPrice, type Preferences } from './model.ts'
import { applyChange, type Change } from './preferences.ts'

type Command = { base: Preferences; op: Change | { type: 'reset' } |
  { type: 'legacy'; tab: number; price: string; accept: boolean } }

async function write({ base, op }: Command) {
  const stored = (await chrome.storage.local.get(prefsKey))[prefsKey]
  if (op.type === 'reset') {
    if (stored === undefined || validPreferences(stored)) throw Error('Las preferencias ya cambiaron.')
    await chrome.storage.local.set({ [prefsKey]: defaults() })
    return
  }
  const current = stored === undefined ? defaults() : stored
  if (!validPreferences(current) || !validPreferences(base)) throw Error('Preferencias incompatibles.')
  if (op.type === 'legacy') {
    const key = String(op.tab)
    const old = (await chrome.storage.session.get(key))[key]
    if (!validPrice(old) || old !== op.price) throw Error('La línea temporal ya no está disponible.')
    if (op.accept) {
      const p = applyChange(current, base, { type: 'add', price: old, name: 'EX-TEST', style: initialStyle })
      await chrome.storage.local.set({ [prefsKey]: p })
    }
    await chrome.storage.session.remove(key)
  } else {
    await chrome.storage.local.set({ [prefsKey]: applyChange(current, base, op) })
  }
}

let queue = Promise.resolve()
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html')) return
  queue = queue.then(() => write(message)).then(() => reply({ ok: true }), error =>
    reply({ error: error instanceof Error ? error.message : 'Error al guardar.' }))
  return true
})
chrome.tabs.onRemoved.addListener(id => { void chrome.storage.session.remove(String(id)) })
