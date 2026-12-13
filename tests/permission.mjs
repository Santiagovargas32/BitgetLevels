import { chromium } from 'playwright'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { permission } from '../src/sync.ts'

// Headless cannot click the native host dialog. Seed only the disposable
// profile, then restore and verify the production manifest before testing.
export async function prepare(root,browser) {
  const dir = resolve(root,'extension'), profile = resolve(root,'profile')
  await cp('dist',dir,{recursive:true})
  const file = resolve(dir,'manifest.json')
  const original = await readFile(file,'utf8')
  const manifest = JSON.parse(original)
  assert.deepEqual(manifest.optional_host_permissions,permission.origins)
  assert.equal(manifest.host_permissions,undefined)
  const options = {
    ...(browser ? { executablePath:browser } : { channel:'chromium' }),
    headless:true, chromiumSandbox:true, locale:'en-US',
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]
  }
  await writeFile(file,original.replace('optional_host_permissions','host_permissions'))
  const setup = await chromium.launchPersistentContext(profile,options)
  try {
    const sw = setup.serviceWorkers()[0] ?? await setup.waitForEvent('serviceworker',{timeout:10000})
    assert.ok(await sw.evaluate(p=>chrome.permissions.contains(p),permission))
  } finally {
    await setup.close()
    await writeFile(file,original)
  }
  return {profile,options,manifest}
}
