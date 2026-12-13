import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

// Action popups live outside context.pages(). Attach only to this extension.
export async function popup(ctx, action) {
  const cdp = await ctx.browser().newBrowserCDPSession()
  try {
    const worker = ctx.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))
    const url = worker.url().replace('worker.js', 'popup.html')
    let target
    for (let i = 0; i < 20; i++) {
      target = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url === url)
      if (target) break
      if (!i) await worker.evaluate(async () => {
        const [win] = await chrome.windows.getAll({windowTypes:['normal']})
        await chrome.windows.update(win.id,{focused:true})
        await chrome.action.openPopup({windowId:win.id})
      })
      await wait(200)
    }
    assert.ok(target, 'Popup no disponible')
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId })
    let index = 0
    const send = (method,params) => new Promise((resolve,reject) => {
      const id = ++index
      function receive(event) {
        const response = JSON.parse(event.message)
        if (event.sessionId !== sessionId || response.id !== id) return
        clearTimeout(timer)
        cdp.off('Target.receivedMessageFromTarget',receive)
        if (response.error || response.result?.exceptionDetails) reject(Error(JSON.stringify(response)))
        else resolve(response.result)
      }
      const timer = setTimeout(()=>reject(Error('Popup sin respuesta')),8000)
      cdp.on('Target.receivedMessageFromTarget',receive)
      const message = JSON.stringify({ id, method, params })
      cdp.send('Target.sendMessageToTarget',{sessionId,message}).catch(reject)
    })
    async function run(fn,...args) {
      const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')'
      return (await send('Runtime.evaluate',{expression,userGesture:true,returnByValue:true,awaitPromise:true})).result.value
    }
    const click = selector => run(s=>{
      const b = document.querySelector(s)
      if (!b?.checkVisibility() || b.disabled) throw Error('Control inactivo ' + s + ' ' + document.body.innerText)
      b.click()
    },selector)
    const fill = (selector,value) => run((s,v)=>{
      const input = document.querySelector(s)
      input.value = String(v)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    },selector,value)
    const read = selector => run(s=>document.querySelector(s)?.textContent,selector)
    async function until(fn) {
      for (let i=0;i<60;i++) {
        if (await run(fn)) return
        await wait(100)
      }
      throw Error(await run(()=>document.body.innerText))
    }
    const save = async () => {
      await click('#save')
      await until(()=>document.querySelector('#editor').hidden)
    }
    const add = async (name,price) => {
      await click('#add')
      await fill('#name',name)
      await fill('#price',price)
      await save()
    }
    const screenshot = async path => {
      const { writeFile } = await import('node:fs/promises')
      const shot = await send('Page.captureScreenshot',{format:'png'})
      await writeFile(path,Buffer.from(shot.data,'base64'))
    }
    await until(()=>document.readyState === 'complete' && document.querySelector('#connection').textContent !== 'Conectando')
    return await action({run,click,fill,read,until,save,add,screenshot})
  } finally { await cdp.detach() }
}
