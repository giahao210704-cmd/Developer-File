import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

const result = await build({
  configFile: false,
  css: {postcss:{plugins:[]}},
  publicDir: false,
  plugins: [react(), tailwind()],
  logLevel: 'error',
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 1000000,
    rollupOptions: { input: 'index.html', output: { inlineDynamicImports: true } },
  },
})
const js = result.output.find((f) => f.fileName.endsWith('.js')).code
const css = result.output
  .filter((f) => f.fileName.endsWith('.css'))
  .map((f) => f.source)
  .join('\n')
const html = (await readFile('index.html', 'utf8'))
  .replace(
    '/studio.svg',
    'data:image/svg+xml;base64,' + (await readFile('public/studio.svg')).toString('base64'),
  )
  .replace(
    '<script type="module" src="/src/studio/main.tsx"></script>',
    () =>
      '<style>' +
      css +
      '</style><script type="module">' +
      js.replaceAll('</script', '<\\/script') +
      '</script>',
  )
await writeFile(process.argv[2] || 'Fusion-Agent-Studio.html', html)
