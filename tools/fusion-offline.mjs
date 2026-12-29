import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
const bundle = await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 1000000,
    rollupOptions: { input: 'fusion/offline.tsx', output: { inlineDynamicImports: true } },
  },
  logLevel: 'error',
})
const icon = (await readFile('public/fusion-180.png')).toString('base64')
const license = await readFile('public/xyflow-license.txt', 'utf8')
const js = bundle.output.find((f) => f.fileName.endsWith('.js')).code
const css = bundle.output
  .filter((f) => f.fileName.endsWith('.css'))
  .map((f) => f.source)
  .join('\n')
const offlineHtml = (start = '') =>
  '<!doctype html><!-- @xyflow/react\n' +
  license +
  '--><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:image/png;base64,' +
  icon +
  '"><title>Oracle Fusion Agentic Application</title><style>' +
  css +
  '</style></head><body>' +
  start +
  '<div id="app"></div><script type="module">' +
  js.replaceAll('</script', '<\\/script') +
  '</script></body></html>'
await writeFile(process.argv[2] || 'Oracle-Agentic-Application-Builder.html', offlineHtml())
if (process.argv[3]) {
  await writeFile(
    process.argv[3],
    offlineHtml('<script>if(!location.hash)location.hash="systems"</script>'),
  )
}
