// The isolated script can only retrieve its own tab's desired price.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const id = sender.tab?.id
  if (message !== 'read' || id === undefined || sender.frameId !== 0 ||
      sender.origin !== 'https://www.bitget.com') return
  const key = String(id)
  void chrome.storage.session.get(key).then(data => reply(data[key] ?? null))
  return true
})
chrome.tabs.onRemoved.addListener(id => { void chrome.storage.session.remove(String(id)) })
