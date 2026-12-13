import {
  type Definition, type Group, type Preferences, type Style, defaults, initialStyle,
  marketKey, nameOf, prefsKey, priceOf, readValues, validName, validPreferences, validPrice, validStyle, visible
} from './model.ts'
import type { Change } from './preferences.ts'
import type { Status } from './protocol.ts'

const el = (id: string) => document.getElementById(id)!
const input = (id: string) => el(id) as HTMLInputElement
const button = (id: string) => el(id) as HTMLButtonElement
const target = el('target') as HTMLSelectElement
const groups = { manual: 'Manuales', auto: 'Automáticas' }
const strokes = ['Continuo','Punteado','Discontinuo']
const selected = new Set<string>()
let tab: number
let prefs = defaults()
let values = readValues(null)
let report: Status | null = null
let corrupt = false
let saving = false
let editor: { base: Preferences; mode: 'add' | 'batch' | 'edit' | 'defaults'; line?: Definition } | undefined
let expanded = false
let style: Style
let delta: Partial<Style>
let loadId = 0

function label(node: HTMLElement, title: string) {
  node.title = title
  node.setAttribute('aria-label',title)
}

function icon(node: HTMLElement, key: string, title: string, caption = '') {
  label(node,title)
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const use = document.createElementNS(svg.namespaceURI,'use')
  use.setAttribute('href','#' + key)
  svg.append(use)
  node.replaceChildren(svg,caption)
}

function action(key: string, title: string, click: () => void) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'icon ' + (key === 'trash' ? 'danger' : '')
  b.dataset.action = key
  icon(b,key,title)
  b.onclick = click
  return b
}

function sample(node: HTMLElement, style: Style) {
  node.style.borderTop = style.width + 'px ' + ['solid','dotted','dashed'][style.stroke] + ' ' + style.color
}

function failure(message = '') { el('error').textContent = message }

function close() {
  editor = undefined
  el('editor').hidden = el('confirm').hidden = true
  el('manager').hidden = corrupt
  button('master').disabled = corrupt
  el('recover').hidden = !corrupt
  failure(corrupt ? 'Preferencias dañadas o de otra versión. Los dibujos se han suspendido.' : '')
}

async function change(op: Change | { type: 'reset' } | { type: 'legacy'; tab: number; price: string; accept: boolean }, base = prefs) {
  if (saving) return
  saving = true
  el('manager').inert = true
  button('save').disabled = true
  try {
    const result = await chrome.runtime.sendMessage({ op, base })
    if (!result?.ok) throw Error(result?.error || 'No se pudo guardar.')
    if (op.type === 'legacy') el('legacy').hidden = true
    close()
    await load()
  } catch (e) {
    failure(e instanceof Error ? e.message : 'Error al guardar.')
  } finally {
    el('manager').inert = false
    button('save').disabled = saving = false
  }
}

function confirmAction(text: string, run: () => void) {
  el('manager').hidden = el('recover').hidden = button('master').disabled = true
  el('confirm').hidden = false
  el('confirm').querySelector('p')!.textContent = text
  button('yes').onclick = run
  button('no').onclick = close
}

function remove(ids: string[]) {
  const base = prefs
  const run = () => void change({ type: 'remove', ids },base)
  if (ids.length > 1) confirmAction('¿Eliminar ' + ids.length + ' líneas manuales? Las automáticas se conservarán.',run)
  else run()
}

function updateStatus() {
  const ready = !!report?.ready
  el('connection').classList.toggle('live', ready)
  el('connection').textContent = !report ? 'Sin conexión' : ready ? 'Conectado' : 'Suspendido'
  el('reason').textContent = report ? (ready ? report.reason + ' · ' + report.interval :
    report.symbol + ' · ' + report.reason) : 'Abre TradingView en Bitget y recarga la página.'
  if (report?.cleanup || (!ready && report?.states.some(s=>s.state === 'Error de API'))) el('reason').textContent = 'Error al retirar un dibujo. Revisa el gráfico.'
  el('reason').title = report?.method || ''
  const states = new Map(report?.states.map(s => [s.id,s.state]))
  for (const l of prefs.lines) {
    const node = document.getElementById('state-' + l.id)
    if (!node) continue
    const state = !visible(prefs,l) ? 'Oculta' : !priceOf(l,values) ? 'Sin datos' :
      !ready ? 'Suspendida' : states.get(l.id) ?? 'Pendiente'
    node.textContent = state
    node.className = 'state ' + (state === 'Sincronizada' ? 'live' : /Error|incompatible/.test(state) ? 'warn' : '')
  }
}

function selection() {
  el('selection').hidden = !selected.size
  el('selection').querySelector('span')!.textContent = selected.size + ' seleccionadas'
  const ids = prefs.lines.filter(l => l.kind === 'manual' && selected.has(l.id)).map(l => l.id)
  button('delete').hidden = !ids.length
  button('delete').textContent = 'Eliminar (' + ids.length + ')'
  button('delete').onclick = () => remove(ids)
  for (const group of ['manual','auto'] as const) {
    const check = input('check-' + group)
    const lines = prefs.lines.filter(l=>l.kind === group)
    const n = lines.filter(l=>selected.has(l.id)).length
    check.checked = !!n && n === lines.length
    check.indeterminate = n > 0 && !check.checked
  }
}

function row(l: Definition) {
  const node = document.createElement('div')
  node.className = 'row'
  node.dataset.id = l.id
  const name = nameOf(l), price = priceOf(l,values)
  const check = document.createElement('input')
  check.type = 'checkbox'
  label(check,'Seleccionar ' + name)
  check.checked = selected.has(l.id)
  check.onchange = () => {
    if (check.checked) selected.add(l.id)
    else selected.delete(l.id)
    selection()
  }
  const swatch = document.createElement('span')
  swatch.className = 'swatch'
  sample(swatch,l.style)
  const identity = document.createElement('div')
  identity.className = 'identity'
  const title = document.createElement('strong')
  title.title = title.textContent = name
  const amount = document.createElement('span')
  amount.textContent = price ? price + ' USDT' : '—'
  if (l.kind === 'auto') amount.title = values.values[l.id]?.period ?? ''
  identity.append(title,amount)
  const state = document.createElement('span')
  state.id = 'state-' + l.id
  const hide = !prefs.hidden.includes(l.id)
  const copy = action('copy',l.kind === 'manual' ? 'Duplicar' : 'Copiar como manual', () => {
    if (price) void change({ type: 'add', price, name: name.slice(0,57) + ' copia', style: l.style })
  })
  copy.disabled = !price
  node.append(check,swatch,identity,state,
    action(hide ? 'eye' : 'off',(hide ? 'Ocultar ' : 'Mostrar ') + name, () => void change({type:'eye',id:l.id})),
    action('edit','Editar ' + name,() => openEditor('edit',l)),copy)
  if (l.kind === 'manual') node.append(action('trash','Eliminar ' + name,() => remove([l.id])))
  return node
}

function render() {
  const list = el('list')
  list.replaceChildren()
  const master = prefs.enabled ? 'Ocultar todas' : 'Mostrar todas'
  icon(el('master'),prefs.enabled ? 'eye' : 'off',master,master)
  for (const id of selected) if (!prefs.lines.some(l=>l.id === id)) selected.delete(id)
  for (const group of ['manual','auto'] as const) {
    const lines = prefs.lines.filter(l=>l.kind === group)
    const head = document.createElement('div')
    head.className = 'heading'
    const check = document.createElement('input')
    check.id = 'check-' + group
    check.type = 'checkbox'
    check.disabled = !lines.length
    label(check,'Seleccionar ' + groups[group])
    check.onchange = () => {
      for (const l of lines) if (check.checked) selected.add(l.id); else selected.delete(l.id)
      render()
    }
    const h = document.createElement('strong')
    h.textContent = groups[group]
    const count = document.createElement('small')
    count.textContent = String(lines.length)
    h.append(count)
    head.append(check,h)
    if (group === 'auto') {
      const expand = action('chevron',expanded ? 'Plegar reglas' : 'Ver reglas',() => { expanded = !expanded; render() })
      expand.setAttribute('aria-expanded',String(expanded))
      if (expanded) expand.style.transform = 'rotate(180deg)'
      head.append(expand)
      h.onclick = () => expand.click()
      h.style.cursor = 'pointer'
    }
    const hide = prefs.groups[group]
    head.append(action(hide ? 'eye' : 'off',(hide ? 'Ocultar ' : 'Mostrar ') + groups[group],
      () => void change({type:'toggle',group})))
    const container = document.createElement('div')
    container.className = 'group'
    list.append(head,container)
    if (!lines.length || (group === 'auto' && !expanded)) {
      const empty = document.createElement('p')
      empty.className = 'empty'
      const n = lines.filter(l => priceOf(l,values)).length
      empty.textContent = group === 'manual' ? 'Añade tu primera línea para verla en el gráfico.' :
        n ? n + ' reglas con datos · Despliega para editar' : 'Sin datos de mercado · Despliega para configurar estilos'
      container.append(empty)
    } else container.append(...lines.map(row))
  }
  selection()
  updateStatus()
}

function preview() {
  const valid = validStyle(style)
  const demo = el('preview')
  const color = valid ? style.color : '#9daebf'
  sample(demo.querySelector('span')!,{...style,color})
  const text = demo.querySelector('b')!
  text.style.color = color
  text.textContent = el('fields').hidden ? 'Vista previa' : input('name').value.trim() || 'Nueva línea'
  if (valid) input('picker').value = color
  for (const node of document.querySelectorAll<HTMLElement>('[data-key]')) {
    const key = node.dataset.key as keyof Style
    const active = editor?.mode !== 'batch' || key in delta
    node.setAttribute('aria-pressed',String(active && node.dataset.value === String(style[key])))
  }
  const fields = [delta.color && 'color', delta.width && 'grosor', delta.stroke !== undefined && 'trazo'].filter(Boolean)
  el('mixed').textContent = editor?.mode === 'batch' ? fields.join(' · ') || 'Sin cambios' : ''
}

function choose(patch: Partial<Style>, typing = false) {
  Object.assign(style,patch)
  Object.assign(delta,patch)
  if (patch.color && !typing) input('hex').value = patch.color
  preview()
}

function initOptions() {
  function option(id: string, key: keyof Style, value: string | number, title: string) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.key = key
    b.dataset.value = String(value)
    label(b,title)
    b.onclick = () => choose({ [key]: value })
    el(id).append(b)
    return b
  }
  for (const color of ['#55e5cc','#54a3ff','#ad86ff','#e82ca1','#ff636d','#ffc14d','#f1f5fa']) {
    const chip = option('colors','color',color,color)
    chip.className = 'chip'
    chip.style.backgroundColor = color
  }
  for (const n of [1,2,3,4]) option('widths','width',n,n + ' px').textContent = String(n)
  for (const n of [0,2,1] as const) {
    const stroke = document.createElement('span')
    sample(stroke,{ stroke:n, color:'currentColor', width:2 })
    option('strokes','stroke',n,strokes[n]!).append(stroke)
  }
  input('hex').oninput = () => choose({ color: input('hex').value.trim().toLowerCase() },true)
  input('picker').oninput = () => choose({ color: input('picker').value })
  input('name').oninput = preview
}

function openEditor(mode: 'add' | 'edit' | 'defaults' | 'batch', line?: Definition) {
  failure()
  editor = { mode, base:prefs, ...(line && {line}) }
  el('manager').hidden = button('master').disabled = true
  el('editor').hidden = false
  el('title').textContent = {add:'Nueva línea',edit:'Editar línea',defaults:'Estilo inicial',batch:'Estilo en lote'}[mode]
  el('fields').hidden = !line && mode !== 'add'
  const auto = line?.kind === 'auto'
  input('name').readOnly = input('price').readOnly = auto
  input('name').value = line ? nameOf(line) : ''
  input('price').value = line ? priceOf(line,values) ?? '' : ''
  input('price').placeholder = auto ? 'Sin datos' : 'Ej. 50000,1'
  el('scope').hidden = mode !== 'batch'
  target.replaceChildren(new Option('Todas las líneas','all'),new Option('Manuales','manual'),new Option('Automáticas','auto'))
  if (selected.size) target.add(new Option('Selección (' + selected.size + ')','selected',true,true),0)
  style = { ...(line?.style ?? prefs.defaults) }
  delta = {}
  input('hex').value = style.color
  el('hint').textContent = mode === 'batch' ? 'Solo se aplican los campos que elijas, también a las ocultas.' :
    mode === 'defaults' ? 'Se usará al añadir nuevas líneas.' : auto ? 'La regla determina el precio.' : ''
  button('reset').onclick = () => choose(mode === 'defaults' ? initialStyle : editor!.base.defaults)
  preview()
  if (mode === 'add' || (mode === 'edit' && !auto)) input('name').focus()
  window.scrollTo(0,0)
}

function save() {
  if (!editor || saving) return
  const { mode, base, line } = editor
  const name = input('name').value.trim()
  const price = input('price').value.trim().replace(',','.')
  if (!el('fields').hidden && line?.kind !== 'auto') {
    if (!validName(name)) return failure('Escribe un nombre de hasta 64 caracteres.')
    if (!validPrice(price)) return failure('Usa un precio positivo con hasta un decimal, sin separadores de miles.')
  }
  if (!validStyle(style)) return failure('Usa un color HEX de seis dígitos, por ejemplo #55e5cc.')
  if (mode === 'add') return void change({type:'add',name,price,style},base)
  if (mode === 'defaults') return void change({type:'defaults',style:delta},base)
  if (line) {
    const op: Change = {type:'edit',id:line.id,style:delta}
    if (line.kind === 'manual') {
      if (name !== line.name) op.name = name
      if (price !== line.price) op.price = price
    }
    return void change(op,base)
  }
  const ids = base.lines.filter(l=>target.value === 'all' || target.value === l.kind ||
    (target.value === 'selected' && selected.has(l.id))).map(l=>l.id)
  if (!ids.length || !Object.keys(delta).length) return failure('Elige un grupo con líneas y al menos un campo.')
  void change({type:'style',ids,style:delta},base)
}

async function load() {
  const ticket = ++loadId
  const data = await chrome.storage.local.get([prefsKey,marketKey])
  if (ticket !== loadId) return
  const stored = data[prefsKey] === undefined ? defaults() : data[prefsKey]
  if (!validPreferences(stored)) {
    corrupt = true
    close()
    return
  }
  prefs = stored
  values = readValues(data[marketKey])
  if (corrupt || (!editor && el('confirm').hidden)) {
    corrupt = false
    close()
  }
  render()
}

async function start() {
  initOptions()
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (active?.id === undefined) return failure('No se encontró la pestaña activa.')
  tab = active.id
  async function poll() {
    report = await chrome.tabs.sendMessage(tab,'status',{ frameId:0 }).catch(() => null)
    updateStatus()
  }
  chrome.storage.local.onChanged.addListener(changes => {
    if (prefsKey in changes || marketKey in changes) void load()
  })
  button('master').onclick = () => void change({type:'toggle',group:'all'})
  button('clear').onclick = () => { selected.clear(); render() }
  button('add').onclick = () => openEditor('add')
  button('batch').onclick = () => openEditor('batch')
  button('defaults').onclick = () => openEditor('defaults')
  button('cancel').onclick = close
  button('recover').onclick = () => confirmAction('¿Reemplazar las preferencias incompatibles? Se perderán las líneas guardadas.',() => void change({type:'reset'}))
  el('editor').onsubmit = e => { e.preventDefault(); save() }
  const old = (await chrome.storage.session.get(String(tab)))[String(tab)]
  if (validPrice(old)) {
    el('legacy').hidden = false
    el('legacy').querySelector('span')!.textContent = 'EX-TEST · ' + old + ' USDT'
    button('import').onclick = () => void change({type:'legacy',tab,price:old,accept:true})
    button('dismiss').onclick = () => void change({type:'legacy',tab,price:old,accept:false})
  }
  await load()
  await poll()
  setInterval(poll,600)
}
void start().catch(() => failure('No se pudo leer la configuración. Recarga la extensión.'))
