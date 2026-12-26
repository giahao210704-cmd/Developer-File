import {
  agents,
  priorities,
  kinds,
  localAnswer,
  overview,
  type Metrics,
  type Page,
  type StudioApp,
  type Template,
} from './catalog'

export const offline = typeof location === 'undefined' || !/^https?:$/.test(location.protocol)
export const defaults = { model: false, live: false, vector: false, telemetry: false }
export async function status() {
  if (offline) return defaults
  try {
    return (await (await fetch('/api/studio')).json()) as typeof defaults
  } catch {
    return defaults
  }
}
async function request(body: object) {
  const r = await fetch('/api/studio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(65000),
  })
  if (!r.ok) throw new Error((await r.json()).error || 'Studio API unavailable.')
  return r
}
export function logEvent(intent: string, agent: string) {
  if (!offline) void request({ intent, agent }).catch(() => {})
}
export async function loadMetrics(): Promise<Metrics> {
  const r = await request({ intent: 'metrics' })
  return (await r.json()).metrics
}
export { priorities }
export function draftBody(page: Page, data: Metrics, t: Template) {
  const items = priorities(page, data)
  const first = items[0]
  const intro =
    t.format === 'Email'
      ? 'Hello team,\n\n'
      : t.format === 'Podcast'
        ? 'Host: Welcome to ' + page.title + '. Here is today’s briefing.\n\n'
        : ''
  const body = items.map((i) => i.name + ' — ' + i.value)
  const decision = first?.risk
    ? first.action + ' and confirm the next steps with the team.'
    : 'Continue monitoring this plan.'
  if (
    t.format === 'Text' ||
    (/brief|short|concise|ngắn/i.test(t.instruction) && t.format !== 'PowerPoint')
  )
    return intro + (first?.value || page.title) + ' ' + decision
  return (
    intro +
    [overview(page, data).title, ...body, decision].join(
      /bullet|list/i.test(t.instruction) ? '\n• ' : '\n\n',
    )
  )
}
export async function advise(
  intent: 'build' | 'ask' | 'summary' | 'draft',
  input: string,
  page: Page,
  app: StudioApp,
  data: Metrics,
  model: boolean,
  template?: Template,
) {
  const local = localAnswer(input, page, data, intent === 'build')
  const fallback = () => ({
    ...local,
    text: template
      ? draftBody(page, data, template)
      : intent === 'summary'
        ? overview(page, data).text
        : local.text,
  })
  if (!model) {
    await new Promise((r) => setTimeout(r, 420))
    return fallback()
  }
  const r = await request({
    intent,
    input,
    app: app.name,
    ask: app.ask,
    summary: app.summaryPrompt,
    format: template?.format,
    agents: page.tiles.map((t) => ({ id: t.kind, prompt: t.prompt })),
    metrics: data,
    live: app.live,
  })
  const reader = r.body?.pipeThrough(new TextDecoderStream()).getReader()
  if (!reader) throw new Error('The advisor stream is unavailable.')
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const event: unknown = JSON.parse(line.slice(6))
        if (!event || typeof event !== 'object' || !('type' in event)) continue
        if (event.type === 'error')
          throw new Error('GPT-OSS-120B did not return a usable response. Check the endpoint.')
        if (event.type !== 'result' || !('text' in event) || typeof event.text !== 'string') continue
        const valid = (value: unknown) =>
          intent === 'build' && Array.isArray(value) ? kinds.filter((k) => value.includes(k)) : []
        return {
          text: event.text,
          added: valid('added' in event ? event.added : []).filter(
            (k) => !page.tiles.some((t) => t.kind === k),
          ),
          removed: valid('removed' in event ? event.removed : []),
        }
      }
    }
    throw new Error('Advisor disconnected before completing the request.')
  } finally {
    await reader.cancel()
  }
}
export function download(filename: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function exportDocument(t: Template, text: string) {
  const name = t.name.replace(/[^\p{L}0-9 _-]/gu, '') || 'Brief'
  if (t.format === 'PowerPoint') {
    const { default: Pptx } = await import('pptxgenjs')
    const ppt = new Pptx()
    ppt.layout = 'LAYOUT_WIDE'
    for (const para of text.split(/\n\n+/)) {
      for (const part of para.match(/[\s\S]{1,420}/g) ?? []) {
        const s = ppt.addSlide()
        s.background = { color: '0B1420' }
        s.addText(t.name, { x: 0.85, y: 1, w: 11, h: 0.7, color: '64C9FF', fontSize: 26, bold: true })
        s.addText(part, { x: 0.85, y: 2, w: 11.5, h: 4.5, color: 'FFFFFF', fontSize: 24, fit: 'shrink' })
      }
    }
    await ppt.writeFile({ fileName: name + '.pptx' })
  } else if (t.format === 'PDF') {
    const { jsPDF } = await import('jspdf')
    const pdf = new jsPDF()
    // Use browser font shaping so multilingual briefs retain accents.
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1697
    const c = canvas.getContext('2d')!
    let y = 0
    const start = () => {
      c.fillStyle = 'white'
      c.fillRect(0, 0, 1200, 1697)
      c.fillStyle = '#155486'
      c.font = 'bold 42px sans-serif'
      c.fillText(t.name, 80, 110, 1040)
      c.font = '28px sans-serif'
      c.fillStyle = '#152435'
      y = 205
    }
    const finish = () => pdf.addImage(canvas, 'PNG', 0, 0, 210, 297)
    start()
    function line(s: string) {
      if (y > 1600) {
        finish()
        pdf.addPage()
        start()
      }
      c.fillText(s, 80, y, 1040)
      y += 44
    }
    for (const p of text.split('\n')) {
      let row = ''
      for (const word of p.split(' ')) {
        if (row && c.measureText(row + word).width > 1040) {
          line(row)
          row = ''
        }
        row += word + ' '
      }
      line(row)
    }
    finish()
    pdf.save(name + '.pdf')
  } else download(name + '.txt', text)
}
export function handoff(t: Template, body: string) {
  const recipient = t.recipient.trim()
  if (t.format === 'Email' && /^[^\s@?&#:]+@[-a-zA-Z0-9.]+\.[a-zA-Z]+$/.test(recipient)) {
    location.href =
      'mailto:' +
      encodeURIComponent(recipient) +
      '?subject=' +
      encodeURIComponent(t.name) +
      '&body=' +
      encodeURIComponent(body)
  } else if (t.format === 'Text' && /^\+?[\d -]{6,20}$/.test(recipient)) {
    location.href = 'sms:' + recipient.replace(/[^+\d]/g, '') + '?body=' + encodeURIComponent(body)
  } else throw new Error('Enter a valid recipient first.')
}
export function manifest(app: StudioApp, version: number) {
  return {
    schemaVersion: 1,
    version,
    application: app,
    bindings: kinds
      .filter((k) => app.pages.some((p) => p.tiles.some((t) => t.kind === k)))
      .map((id) => ({ id, module: agents[id].module, source: app.live ? 'fusion-gateway' : 'mock' })),
    model: 'openai/gpt-oss-120b',
    permissions: { writeback: false, externalDelivery: 'manual' },
  }
}
