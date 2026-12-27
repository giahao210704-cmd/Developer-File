import { useState, useRef, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'motion/react'
import {
  ArrowUpRight,
  Box,
  Check,
  Cpu,
  Download,
  FileText,
  Globe,
  HardDrive,
  MemoryStick,
  Music2,
  Network,
  RefreshCw,
  Server,
  Upload,
} from 'lucide-react'
import { z } from 'zod'
import { locale, tr } from './locale'
import { saveFile } from './schema'
import { Window } from './ui'

const names = ['blue', 'green', 'violet'] as const
const track = z.enum(names)
const count = z.number().nonnegative()
const bytes = z.object({ used: count, total: z.number().positive() })
const system = z.object({
  time: count,
  cpu: z.object({ cores: z.number().positive(), percent: count.max(100).nullable() }),
  memory: bytes,
  disk: bytes.extend({ free: count }),
  machine: z.object({
    hypervisor: z.string(),
    nested: z.boolean(),
    architecture: z.string(),
    block: count,
    network: count,
    audio: z.boolean(),
    graphics: z.boolean(),
  }),
  gateways: z.record(track, z.boolean()),
  rollout: z
    .object({
      phase: z.enum(['updating', 'complete', 'restoring', 'restored', 'attention']),
      active: track.nullable(),
      completed: z.array(track),
      updated: count,
    })
    .nullable(),
})
const rolloutLabel = {
  updating: 'Updating',
  complete: 'Completed',
  restoring: 'Restoring',
  restored: 'Rolled back',
  attention: 'Review required',
}
const allocation = z.object({
  session: track,
  tracks: z.record(
    track,
    z.object({
      revision: z.string().regex(/^[0-9a-f]{12}$/),
      weight: count.max(100),
      pinned: z.boolean(),
    }),
  ),
})
const number = (value: number) => value.toLocaleString(locale(), { maximumFractionDigits: 1 })
const gib = (value: number) => number(value / 2 ** 30) + ' GiB'
const clock = (time: number) =>
  new Date(time * 1000).toLocaleTimeString(locale(), { timeZone: 'Asia/Ho_Chi_Minh', hour12: false })

function Notepad({ initial, open }: { initial: string; open: boolean }) {
  const textarea = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (open) textarea.current?.focus()
  }, [open])
  const [note, setNote] = useState(initial)
  const [failed, fail] = useState(false)
  return (
    <div className="systemNotes">
      <label>
        {tr('Local note')}
        <textarea
          ref={textarea}
          aria-label={tr('Local note')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={24000}
        />
      </label>
      <div>
        <label className="noteImport">
          <Upload />
          {tr('Open text file')}
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                if (file.size > 24000 || !file.name.toLowerCase().endsWith('.txt')) throw Error()
                setNote(await file.text())
                fail(false)
              } catch {
                fail(true)
              }
            }}
          />
        </label>
        <button
          disabled={!note.trim()}
          onClick={() => saveFile('Studio-notes.txt', note, 'text/plain;charset=utf-8')}
        >
          <Download />
          {tr('Save text file')}
        </button>
      </div>
      <small role="status">
        {tr(
          failed ? 'Choose a .txt file up to 24 KB.' : 'Save before closing. Notes stay on this device.',
        )}
      </small>
    </div>
  )
}

export function Infrastructure() {
  const reduced = useReducedMotion()
  const [notes, openNotes] = useState(false)
  const [initial, seed] = useState<string>()
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['linux-resources'],
    enabled: location.protocol.startsWith('http'),
    retry: false,
    refetchInterval: 5000,
    queryFn: async ({ signal }) => {
      const get = async (path: string) => {
        const r = await fetch('/api/devops/' + path, { cache: 'no-store', signal })
        if (!r.ok) throw Error()
        return r.json()
      }
      const [metrics, policy] = await Promise.all([get('system'), get('deployment')])
      return { stats: system.parse(metrics), policy: allocation.parse(policy) }
    },
  })
  const stats = data?.stats
  const policy = data?.policy
  const machine = stats?.machine
  const rollout = stats?.rollout
  const healthy = stats ? names.filter((key) => stats.gateways[key]).length : 0
  const cards = stats
    ? [
        {
          title: 'CPU',
          icon: Cpu,
          value: stats.cpu.percent === null ? '—' : number(stats.cpu.percent) + '%',
          percent: stats.cpu.percent,
          caption: number(stats.cpu.cores) + ' vCPU',
        },
        {
          title: 'RAM',
          icon: MemoryStick,
          value: gib(stats.memory.used),
          percent: (100 * stats.memory.used) / stats.memory.total,
          caption: '/ ' + gib(stats.memory.total),
        },
        {
          title: 'Disk',
          icon: HardDrive,
          value: gib(stats.disk.used),
          percent: (100 * stats.disk.used) / stats.disk.total,
          caption: gib(stats.disk.free) + ' ' + tr('available'),
        },
      ]
    : []
  return (
    <Window title="Infrastructure" wide>
      <div className="systemPanel">
        <div className="systemBanner">
          <span className="systemHost">
            <Server />
            Linux{' '}
            {machine && (
              <>
                {' '}
                · {machine.hypervisor.toUpperCase()} · {machine.architecture}
              </>
            )}
          </span>
          <span className="systemTime">{stats && !isError && clock(stats.time) + ' ICT'}</span>
          <button
            title={tr('Refresh')}
            aria-label={tr('Refresh')}
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={isFetching ? 'spin' : ''} />
          </button>
        </div>
        {isError || (!stats && !isFetching) ? (
          <div className="systemError" role="alert">
            {tr('Linux metrics unavailable')}{' '}
            <button onClick={() => void refetch()}>{tr('Retry')}</button>
          </div>
        ) : !stats || !machine || !policy ? (
          <div className="skeleton" role="status">
            {tr('Loading')}
          </div>
        ) : (
          <>
            <div className="systemMeters">
              {cards.map(({ title, icon: Icon, percent, value, caption }) => (
                <section key={title} data-warn={percent !== null && percent >= 90}>
                  <h3>
                    <Icon />
                    {tr(title)}
                  </h3>
                  <div>
                    <strong>{value}</strong>
                    <small>{caption}</small>
                  </div>
                  <div
                    className="systemBar"
                    role="meter"
                    aria-label={tr(title)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent === null ? undefined : Math.round(Math.min(100, percent))}
                  >
                    <motion.i
                      initial={false}
                      animate={{ width: Math.min(100, percent ?? 0) + '%' }}
                      transition={{ duration: reduced ? 0 : 0.35 }}
                    />
                  </div>
                </section>
              ))}
            </div>
            <div className="systemGrid">
              <section>
                <h3>
                  <Box />
                  {tr('API gateways')}
                  <small>
                    {healthy}/3 {tr('ready')}
                  </small>
                </h3>
                {names.map((key) => (
                  <div className="systemRow" key={key} data-track={key}>
                    <strong>
                      <i />
                      {key}
                    </strong>
                    <code title={policy.tracks[key].revision}>
                      {policy.tracks[key].revision.slice(0, 7)}
                    </code>
                    <span title={tr('New sessions')}>{policy.tracks[key].weight}%</span>
                    <span data-ok={stats.gateways[key]}>
                      {stats.gateways[key] && <Check />}
                      {tr(stats.gateways[key] ? 'Ready' : 'Unavailable')}
                    </span>
                  </div>
                ))}
                <footer>
                  <span>
                    {tr('This session')} · {policy.session}
                  </span>
                  <span>{tr('New sessions')} %</span>
                </footer>
              </section>
              <section>
                <h3>
                  <Network />
                  {tr('Devices')}
                </h3>
                {[
                  [tr('Block devices'), machine.block],
                  [tr('Network interfaces'), machine.network],
                  [
                    tr('Graphics') + ' / ' + tr('Audio'),
                    [machine.graphics, machine.audio].map((v) => tr(v ? 'Yes' : 'No')).join(' / '),
                  ],
                  ['/dev/kvm', tr(machine.nested ? 'Available' : 'Unavailable')],
                ].map(([label, value]) => (
                  <div className="systemPair" key={label}>
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
              </section>
            </div>
            <div className="systemRoll" data-phase={rollout?.phase} role="status">
              <span>{tr('Rolling deployment')}</span>
              {rollout ? (
                <>
                  <div aria-hidden="true">
                    {names.map((key) => (
                      <i
                        key={key}
                        data-done={rollout.completed.includes(key)}
                        data-active={rollout.active === key}
                      />
                    ))}
                  </div>
                  <strong>
                    {tr(rolloutLabel[rollout.phase])} {rollout.active} · {rollout.completed.length}/3
                  </strong>
                </>
              ) : (
                <small>{tr('No deployment history')}</small>
              )}
            </div>
          </>
        )}
        <div className="systemLinks">
          <a href="/applications/" target="_blank" rel="noopener noreferrer">
            <Globe />
            {tr('Open Builder')}
            <ArrowUpRight />
          </a>
          <button
            aria-expanded={notes}
            onClick={() => {
              if (initial === undefined)
                seed(
                  stats && !isError
                    ? [
                        'Agentic Application Builder · Linux · ' + clock(stats.time) + ' ICT',
                        ...cards.map((c) => tr(c.title) + '  ' + c.value + ' ' + c.caption),
                        tr('API gateways') + '  ' + healthy + '/3',
                        '',
                      ].join('\n')
                    : '',
                )
              openNotes(!notes)
            }}
          >
            <FileText />
            Notepad
          </button>
          <a href="https://open.spotify.com/" target="_blank" rel="noopener noreferrer">
            <Music2 />
            Spotify Web
            <ArrowUpRight />
          </a>
        </div>
        {initial !== undefined && (
          <div hidden={!notes}>
            <Notepad initial={initial} open={notes} />
          </div>
        )}
      </div>
    </Window>
  )
}
