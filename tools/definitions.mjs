import { build } from 'vite'
import { writeFile } from 'node:fs/promises'
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    ssr: 'src/studio/catalog.ts',
    write: false,
    rollupOptions: { external: ['lucide-react'], output: { format: 'es' } },
  },
})
const { project, presets, agents, kinds, example } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(
      bundle.output[0].code.replaceAll(
        '"lucide-react"',
        JSON.stringify(import.meta.resolve('lucide-react')),
      ),
    ).toString('base64')
)
const { app } = project(presets[0])
const stable = new Map()
function save(file, data) {
  return writeFile(
    file,
    JSON.stringify(
      data,
      (key, val) => {
        if (typeof val === 'string' && /^[\da-f]{32}$/.test(val)) {
          if (!stable.has(val)) stable.set(val, 'item-' + (stable.size + 1))
          return stable.get(val)
        }
        return val
      },
      2,
    ) + '\n',
  )
}
await save('infra/agentic_app_summary.json', app)
await save('infra/agent_dashboard_tiles.json', app.pages[0].tiles)
await save(
  'infra/worker_bundles.json',
  kinds.map((id) => ({
    id,
    name: agents[id].name,
    module: agents[id].module,
    prompt: agents[id].prompt,
  })),
)
await save('reports/fusion-metrics.example.json', example)
