import { validPrice } from './model.ts'

const el = (id: string) => document.getElementById(id)!
const input = el('price') as HTMLInputElement
const save = el('save') as HTMLButtonElement
const remove = el('remove') as HTMLButtonElement

async function start() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const id = tab?.id
  if (id === undefined) return
  const key = String(id)
  const previous = (await chrome.storage.session.get(key))[key]
  let price = validPrice(previous) ? previous : null
  input.value = price ?? ''
  const send = (message: string) => chrome.tabs.sendMessage(id, message, { frameId: 0 })
  async function render() {
    const data = await send('status').catch(() => null)
    el('pair').textContent = data ? [data.symbol, data.interval].join(' · ') : 'Sin conexión al gráfico'
    el('method').textContent = data?.method ?? 'Revisa el acceso a www.bitget.com y recarga la extensión y la pestaña.'
    el('reason').textContent = data?.reason ?? ''
    el('status').textContent = [data?.status ?? 'Sin diagnóstico', price].filter(Boolean).join(' · ')
    save.textContent = price ? 'Actualizar' : 'Crear línea'
    save.disabled = data?.ready !== true
    remove.disabled = !price
  }
  async function change(value: string | null) {
    if (value !== null && !validPrice(value)) {
      el('error').textContent = 'Usa un precio positivo con hasta un decimal, sin separadores de miles.'
      return
    }
    el('error').textContent = ''
    await chrome.storage.session.set({ [key]: value })
    price = value
    input.value = price ?? ''
    await send('refresh').catch(() => { el('error').textContent = 'Recarga la página para aplicar el cambio.' })
    await render()
  }
  save.onclick = () => void change(input.value.trim().replace(',', '.'))
  remove.onclick = () => void change(null)
  await render()
  setInterval(render, 600)
}
void start()
