// Only known, local draft operations. Never accept a command, path, environment or script from a client.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const script = fileURLToPath(new URL('./vendor/aistudio.mjs', import.meta.url))
const run = promisify(execFile)
const widgetIds = new Map(
  Object.entries({
    Chart: 'CHART',
    Card: 'CARD',
    'Message List': 'MESSAGES_LIST',
    'Change List': 'CHANGE_LIST',
    Record: 'RECORD',
    'Multi Record': 'MULTIRECORD',
    Sankey: 'SANKEY',
    'Artifacts Review': 'ARTIFACT_PREVIEW',
    Multicard: 'MULTICARD',
  }),
)
const validText = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0')
const code = (v) => validText(v, 60) && /^[A-Z][A-Z0-9_]+$/.test(v)
function validName(v) {
  return validText(v, 150) && !!v.trim() && !/^[-@]/.test(v.trim())
}
export function validLayout(p) {
  return (
    !!p &&
    validName(p.title) &&
    code(p.code) &&
    validText(p.subtitle, 300) &&
    validText(p.summary, 1500) &&
    [1, 2].includes(p.columns) &&
    Array.isArray(p.slots) &&
    p.slots.length > 0 &&
    p.slots.length <= 16 &&
    p.slots.every(
      (w) =>
        w && validName(w.title) && code(w.code) && validText(w.prompt, 1800) && widgetIds.has(w.display),
    )
  )
}
function installed() {
  try {
    return (
      createHash('sha256').update(readFileSync(script)).digest('hex') ===
      '15c46aaf2125ca28995ca28b1626fabc2fa3cbf524fb22543b42bc7191adc674'
    )
  } catch {
    return false
  }
}
async function local(cwd, args) {
  const { stdout } = await run(process.execPath, [script, ...args], {
    cwd,
    env: { HOME: cwd, TMPDIR: cwd, LANG: 'C.UTF-8' },
    timeout: 10000,
    maxBuffer: 2000000,
    shell: false,
  })
  if (args[0] === 'version') return stdout.trim()
  const result = JSON.parse(stdout)
  if (!result.ok || result.result?.ok === false) throw Error('CLI rejected draft')
  return result.result
}
export async function oracleVersion() {
  if (!installed()) return null
  return local(tmpdir(), ['version'])
}
export async function compile(p) {
  if (!validLayout(p) || !installed()) throw Error('Invalid layout or missing CLI')
  const root = await mkdtemp(join(tmpdir(), 'studio-'))
  const file = 'src/apps/' + p.code.toLowerCase() + '.app'
  async function apply(command, value) {
    await writeFile(join(root, 'request.json'), JSON.stringify(value), { mode: 0o600 })
    return local(root, [command, '--file', file, '--args', '@request.json'])
  }
  try {
    await local(root, ['do-create-app', '--name', p.title, '--app-code', p.code])
    await apply('do-modify-app-config', {
      patch: {
        title: p.title,
        subTitle: p.subtitle || null,
        enableFileUpload: false,
        summary: p.summary ? { agentCode: p.slots[0].code, prompt: p.summary } : null,
      },
    })
    const ops = [{ op: 'set-layout', layout: String(p.columns) }]
    for (const [i, slot] of p.slots.entries()) {
      const key = 'slot_' + (i + 1)
      await apply('do-add-agent', {
        agentKey: key,
        agentCode: slot.code,
        config: {
          name: slot.title,
          displayPrompt: slot.prompt,
          displayWidgetList: ['ORA_LAYOUT_' + widgetIds.get(slot.display)],
        },
      })
      ops.push({
        op: 'upsert-container',
        container: { id: 'panel_' + (i + 1), title: slot.title, agents: [key] },
        place: { lane: p.columns === 2 && i % 2 ? 'secondLane' : 'firstLane' },
      })
    }
    await apply('do-modify-page-pattern', { ops })
    const report = await local(root, ['validate-app', '--file', file])
    if (!report.ok || report.errorCount) throw Error('Draft validation failed')
    const artifact = JSON.parse(await readFile(join(root, file), 'utf8'))
    if (artifact.status !== 'DRAFT' || artifact.code !== p.code) throw Error('Unexpected draft')
    return { artifact, warnings: report.warningCount, checked: true }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
