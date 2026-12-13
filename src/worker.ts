import { download } from './client.ts'
import { Market, alarmName, permission, autoKey, syncKey } from './sync.ts'
import { defaults, marketKey, readValues, initialStyle, prefsKey, validPreferences, validPrice, type Preferences } from './model.ts'
import { applyChange, type Change } from './preferences.ts'

type Command = { base: Preferences; op: Change | { type: 'reset' } | { type:'copy'; id:string; period:string; price:string } |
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
  if (op.type === 'copy') {
    const line = current.lines.find(l => l.id === op.id)
    if (line?.kind !== 'auto') throw Error('Regla desconocida.')
    const cache = readValues((await chrome.storage.local.get(marketKey))[marketKey])
    const value = cache.values[line.id]
    if (!value || value.period !== op.period || value.price !== op.price)
      throw Error('El nivel cambió o caducó. Revisa su precio.')
    const p = applyChange(current,base,{type:'add',price:value.price,name:line.id + ' copia',style:line.style})
    await chrome.storage.local.set({[prefsKey]:p})
  } else if (op.type === 'legacy') {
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

const market = new Market({
  clock:Date.now, download,
  read:() => chrome.storage.local.get([marketKey,autoKey,syncKey]),
  save:data => chrome.storage.local.set(data),
  allowed:() => chrome.permissions.contains(permission),
  async schedule(when) {
    const alarm = await chrome.alarms.get(alarmName)
    if (when === null) {
      if (alarm) await chrome.alarms.clear(alarmName)
    } else if (alarm?.scheduledTime !== when) await chrome.alarms.create(alarmName,{when})
  }
})

function recover() { void market.check().catch(console.warn) }
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === alarmName) recover() })
chrome.runtime.onStartup.addListener(recover)
chrome.permissions.onRemoved.addListener(removed => {
  if (removed.origins?.includes(permission.origins[0]!)) void market.revoke().catch(console.warn)
})

let queue = Promise.resolve()
chrome.runtime.onInstalled.addListener(details => {
  // 0.2.0 had all nine eyes on, even for an untouched, unsaved profile.
  if (details.reason !== 'update' || details.previousVersion !== '0.2.0') return
  queue = queue.then(async () => {
    if ((await chrome.storage.local.get(prefsKey))[prefsKey] === undefined)
      await chrome.storage.local.set({[prefsKey]:defaults(true)})
  }).catch(console.warn)
})
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  if (message === 'resume' && sender.frameId === 0 && sender.tab &&
      /^https:\/\/www\.bitget\.com\/(futures|trade-swap)\/usdt\/BTCUSDT\/?([?#].*)?$/.test(sender.url ?? '')) {
    recover()
    return
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return
  let job: Promise<void>
  if (message === 'refresh') job = market.refresh()
  else if (message === 'auto-on' || message === 'auto-off') job = market.automatic(message === 'auto-on')
  else if (typeof message?.op?.type === 'string') {
    job = queue.then(() => write(message))
    queue = job.catch(() => {})
  } else return
  void job.then(() => reply({ok:true}), error =>
    reply({error:error instanceof Error ? error.message : 'Error al guardar.'}))
  return true
})
chrome.tabs.onRemoved.addListener(id => { void chrome.storage.session.remove(String(id)) })
recover()
