import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'

await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/main.ts', 'src/isolated.ts', 'src/worker.ts', 'src/popup.ts'],
  outdir: 'dist', bundle: true, format: 'iife', target: 'chrome120'
})
for (const name of ['manifest.json', 'popup.html', 'popup.css']) {
  await copyFile('src/' + name, 'dist/' + name)
}
