import { setTimeout as wait } from 'node:timers/promises'

// The action popup is a separate Chrome target, absent from context.pages().
// Attach only to this extension's own popup in the disposable test profile.
export async function popup(ctx, price) {
  const cdp = await ctx.browser().newBrowserCDPSession()
  try {
    const worker = ctx.serviceWorkers()[0]
    const url = worker.url().replace('worker.js', 'popup.html')
    let target
    for (let i = 0; i < 15; i++) {
      target = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url === url)
      if (target) break
      if (!i) await worker.evaluate(() => chrome.action.openPopup())
      await wait(200)
    }
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId })
    const run = expression => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Popup sin respuesta')), 3000)
      cdp.once('Target.receivedMessageFromTarget', ({ message }) => {
        clearTimeout(timer)
        const reply = JSON.parse(message)
        if (reply.result?.exceptionDetails) reject(Error('Error en el popup'))
        else resolve(reply.result?.result?.value)
      })
      const message = JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })
      cdp.send('Target.sendMessageToTarget', { sessionId, message }).catch(reject)
    })
    await wait(700)
    if (price === null) await run('document.querySelector("#remove").click()')
    else {
      await run('document.querySelector("#price").value=' + JSON.stringify(String(price)))
      await run('document.querySelector("#save").click()')
    }
    await wait(1400)
    return await run('document.querySelector("#status").textContent')
  } finally {
    await cdp.detach()
  }
}
