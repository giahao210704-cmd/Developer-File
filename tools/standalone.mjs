import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { build } from 'vite'
import { readFile, writeFile, unlink } from 'node:fs/promises'

const data = await readFile('reports/demo-plans.json', 'utf8')
const result = await build({
  configFile: false,
  css: {postcss:{plugins:[]}},
  plugins: [react(), tailwind()],
  logLevel: 'error',
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 1000000,
    rollupOptions: { input: 'allocation/index.html', output: { inlineDynamicImports: true } },
  },
})
const css = result.output
  .filter((f) => f.fileName.endsWith('.css'))
  .map((f) => f.source)
  .join('\n')
const js = result.output.find((f) => f.fileName.endsWith('.js')).code
const html = (await readFile('allocation/index.html', 'utf8'))
  .replace(
    '/logo.svg',
    'data:image/svg+xml;base64,' + (await readFile('public/logo.svg')).toString('base64'),
  )
  .replace(
    '<script type="module" src="/src/allocation/main.tsx"></script>',
    () =>
      '<style>' +
      css +
      '</style><script type="module">window.smartDemo=' +
      data +
      ';\n' +
      js.replaceAll('</script', '<\\/script') +
      '</script>',
  )
await writeFile('reports/Smart-Allocation.html', html)
await unlink('reports/demo-plans.json')
