import { z } from 'zod'
import { type Agent, type App, channels, createApp, newMessage, domainOf } from './schema'
const map = {
  operations: 'Logistics',
  sales: 'Sales',
  workforce: 'Workforce',
  finance: 'Financial',
  sourcing: 'Procurement',
  benefits: 'Payroll',
  payables: 'Invoice',
  industry: 'Inventory',
  intelligence: 'Forecasting',
} as const satisfies Record<string, Agent['id']>
const classic = z.object({
  name: z.string(),
  code: z.string(),
  description: z.string(),
  pages: z
    .array(
      z.object({
        columns: z.number(),
        summary: z.boolean(),
        tiles: z.array(
          z.object({ kind: z.enum(mapKeys()), name: z.string(), prompt: z.string(), wide: z.boolean() }),
        ),
      }),
    )
    .min(1),
  templates: z.array(
    z.object({ name: z.string(), instruction: z.string(), recipient: z.string(), format: z.string() }),
  ),
})
function mapKeys() {
  return Object.keys(map) as (keyof typeof map)[]
}
export function convertClassic(data: unknown) {
  const old = classic.parse(data)
  const tiles = old.pages.flatMap((p) => p.tiles)
  const app = createApp(
    old.name,
    tiles.map((t) => map[t.kind]),
    undefined,
    old.description,
  )
  app.code = old.code
  app.summary = old.pages[0].summary
  app.columns = old.pages[0].columns
  app.widgets = app.widgets.map((w, i) => ({
    ...w,
    title: tiles[i].name,
    prompt: tiles[i].prompt,
    span: tiles[i].wide ? 12 : 6,
  }))
  app.comms = old.templates.map((t) => {
    const channel =
      channels.find((f) => f === t.format) ?? (t.format === 'Text' ? 'SMS' : 'In-App Notification')
    return { ...newMessage(channel, t.name, t.recipient || 'COO'), instructions: t.instruction }
  })
  return app
}
export function activeClassic() {
  const saved = JSON.parse(localStorage.getItem('fusion.agent.studio.v1') || 'null')
  const source = saved?.projects.find((p: { app: { id: string } }) => p.app.id === saved.active)
  if (!source) throw Error('Open a classic application first or import its JSON manifest.')
  return convertClassic(source.app)
}
export function fusionBindings(app: App) {
  return app.widgets.map((w) => ({
    widgetId: w.id,
    module: domainOf(w.agent),
    agent: w.agent,
    binding: w.binding,
    source: w.table ? [w.table.snapshot.provider, w.table.snapshot.reference].join(' · ') : app.source,
    permission: w.table ? 'snapshot-read' : 'mock-read',
  }))
}
