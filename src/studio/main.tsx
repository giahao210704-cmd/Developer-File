import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  CloudCheck,
  Copy,
  Database,
  Download,
  Eye,
  FileJson,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Redo2,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import './studio.css'
import { newId } from '../workflow'
import {
  agents,
  example,
  presets,
  project,
  tile,
  validate,
  type Action,
  type ChatLine,
  type Kind,
  type Metrics,
  type Mode,
  type Page,
  type Project,
  type StudioApp,
  type Template,
  type Tile,
} from './catalog'
import { AgentDashboardTiles, Wave } from './AgentDashboardTiles'
import { Actions, Field, Settings, Templates, Toggle } from './Editors'
import {
  Architecture,
  Catalog,
  Chat,
  Composer,
  Modal,
  NewApp,
  RightPanel,
  type Priority,
} from './Panels'
import {
  advise,
  defaults,
  download,
  exportDocument,
  handoff,
  loadMetrics,
  logEvent,
  manifest,
  priorities,
  status,
} from './runtime'

const storage = 'fusion.agent.studio.v1'
type Library = { active: string; projects: Project[] }
function restore(): Library {
  try {
    const state = JSON.parse(localStorage.getItem(storage) || 'null') as Library
    if (state?.projects.some((p) => p.app.id === state.active)) return state
  } catch {
    /* storage may be disabled */
  }
  const p = project(presets[0])
  return { active: p.app.id, projects: [p] }
}
function Studio() {
  const [library, save] = useState(restore)
  const [stored, setStored] = useState(true)
  const [mode, setMode] = useState<Mode>('Build')
  const [dialog, show] = useState('')
  const [panel, switchPanel] = useState('')
  const [pageId, navigate] = useState('')
  const [config, configure] = useState(defaults)
  const [tab, setTab] = useState('Settings')
  const [zoom, scale] = useState(100)
  const [focus, expand] = useState(false)
  const [busy, working] = useState(false)
  const [message, toast] = useState('')
  const [liveData, setLive] = useState<Metrics>()
  const [review, setReview] = useState<Priority>()
  const [summary, summarize] = useState({ key: '', text: '' })
  const [draft, setDraft] = useState<{ template: Template; body: string }>()
  const [reply, answer] = useState('')
  const [snapshot, preserve] = useState<Page>()
  const [history, track] = useState<{ past: StudioApp[]; future: StudioApp[] }>({ past: [], future: [] })
  const [section, setSection] = useState<Tile>()
  const timer = useRef(0)
  function notice(s: string) {
    toast(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => toast(''), 5000)
  }
  const current = library.projects.find((p) => p.app.id === library.active)!
  const version = current.version
  const editing = mode === 'Build'
  const app = mode === 'Published' && current.released ? current.released : current.app
  const page = app.pages.find((p) => p.id === pageId) || app.pages[0]
  const data = app.live && liveData ? liveData : example
  const blocked = app.live && !liveData
  const key = JSON.stringify([page, app.summaryPrompt, data])
  const items = priorities(page, data)
  const actions = items.filter((i) => i.risk)
  const visible = actions.length ? actions : items.slice(0, 1)
  function decisionKey(item: Priority) {
    return JSON.stringify([mode === 'Published' ? version : 'preview', app.live, item.id, item.value])
  }
  const decisions = Object.fromEntries(visible.map((i) => [i.id, current.decisions[decisionKey(i)]]))
  const feedback =
    busy || message ? (
      <div className={'notice ' + (busy ? 'generating' : '')} role="status">
        {busy ? (
          <>
            <Sparkles />
            Generating content…
          </>
        ) : (
          message
        )}
      </div>
    ) : null
  const topDialog = dialog ? document.querySelector('dialog') : null
  useEffect(() => {
    void status().then(configure)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(library))
      setStored(true)
    } catch {
      setStored(false)
    }
  }, [library])
  useEffect(() => {
    let active = true
    if (app.live && !liveData)
      void loadMetrics()
        .then((d) => {
          if (active) setLive(d)
        })
        .catch((e) => {
          if (active) notice(e.message)
        })
    return () => {
      active = false
    }
  }, [app.id, app.live, liveData])
  function change(patch: Partial<Project>) {
    const id = current.app.id
    save((old) => ({
      ...old,
      projects: old.projects.map((p) => (p.app.id === id ? { ...p, ...patch } : p)),
    }))
  }
  function update(patch: Partial<StudioApp>) {
    if (!editing) return
    track((h) => ({ past: [...h.past.slice(-49), app], future: [] }))
    change({ app: { ...app, ...patch } })
  }
  function patch(p: Partial<Page>) {
    update({ pages: app.pages.map((x) => (x.id === page.id ? { ...x, ...p } : x)) })
  }
  function undo(redo = false) {
    const { past, future } = history
    const next = redo ? future[0] : past.at(-1)
    if (!next || !editing) return
    change({ app: next })
    track(
      redo
        ? { past: [...past, app], future: future.slice(1) }
        : { past: past.slice(0, -1), future: [app, ...future] },
    )
  }
  function switchMode(m: Mode) {
    setMode(m)
    show('')
    expand(false)
    switchPanel('')
    scale(100)
    answer('')
  }
  useEffect(() => {
    function keypress(e: KeyboardEvent) {
      if (e.key === 'Escape' && !dialog) {
        switchPanel('')
        expand(false)
      }
      if (dialog || !(e.metaKey || e.ctrlKey)) return
      if (e.key === 'Enter') {
        e.preventDefault()
        switchMode(editing ? 'Preview' : 'Build')
      }
      if (
        e.key.toLowerCase() === 'z' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault()
        undo(e.shiftKey)
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        exportApp()
      }
    }
    window.addEventListener('keydown', keypress)
    return () => window.removeEventListener('keydown', keypress)
  })
  async function perform(operation: () => Promise<void>) {
    if (busy) return
    working(true)
    try {
      await operation()
    } catch (e) {
      notice(e instanceof Error ? e.message : 'Unable to complete this operation.')
    } finally {
      working(false)
    }
  }
  function activate(id: string) {
    if (busy) {
      notice('Wait for the current operation to finish.')
      return
    }
    save((l) => ({ ...l, active: id }))
    navigate('')
    setTab('Settings')
    summarize({ key: '', text: '' })
    switchMode('Build')
    track({ past: [], future: [] })
    preserve(undefined)
    setLive(undefined)
  }
  function create(n: number, input?: string) {
    if (busy) {
      notice('Wait for the current operation to finish.')
      return
    }
    const p = project(presets[n])
    if (input) {
      p.app.description = input.slice(0, 500)
      p.chat = []
      const match = presets.slice(1).find((v) => agents[v.kinds[0]].terms.test(input)) || presets[0]
      p.app.name = match.name
      p.app.pages[0].title = match.name
      p.app.code = match.name.toUpperCase().replace(/ /g, '_')
      p.app.pages[0].summary = true
    }
    save((l) => ({ projects: [p, ...l.projects], active: p.app.id }))
    activate(p.app.id)
    if (input) void chat(input, p)
  }
  async function chat(input: string, target = current) {
    if (busy) return
    if (blocked && target === current) {
      notice('Live data is unavailable. Switch off live data to use the local template.')
      return
    }
    const a = target.app
    const selected = target === current ? page : a.pages[0]
    const lines: ChatLine[] = [...target.chat, { from: 'me', text: input }]
    const set = (line?: ChatLine, result?: { added: Kind[]; removed: Kind[] }) =>
      save((l) => ({
        ...l,
        projects: l.projects.map((p) => {
          if (p.app.id !== a.id) return p
          const next = { ...p, chat: line ? [...lines, line] : lines }
          if (!result) return next
          return {
            ...next,
            app: {
              ...p.app,
              pages: p.app.pages.map((x) =>
                x.id !== selected.id
                  ? x
                  : {
                      ...x,
                      tiles: [
                        ...x.tiles.filter((t) => !result.removed.includes(t.kind)),
                        ...result.added.filter((k) => !x.tiles.some((t) => t.kind === k)).map(tile),
                      ],
                    },
              ),
            },
          }
        }),
      }))
    set()
    working(true)
    try {
      const response = await advise('build', input, selected, a, a.live ? data : example, config.model)
      if (response.added.length || response.removed.length)
        track((h) => ({ past: [...h.past.slice(-49), a], future: [] }))
      set({ from: 'studio', text: response.text, linked: response.added }, response)
    } catch (e) {
      set({ from: 'studio', text: e instanceof Error ? e.message : 'Unable to complete request.' })
    } finally {
      working(false)
    }
  }
  function ask(input: string) {
    if (blocked) {
      notice('Live data is unavailable.')
      return
    }
    void perform(async () => {
      const r = await advise('ask', input, page, app, data, config.model)
      answer(r.text)
      show('reply')
    })
  }
  function add(kind: Kind | 'summary') {
    if (kind === 'summary') patch({ summary: true, summarySlot: 0 })
    else patch({ tiles: [...page.tiles, tile(kind)] })
    show('')
    switchPanel('')
  }
  function open(id: string) {
    if (id === 'summary') {
      show('summary')
      return
    }
    setSection(page.tiles.find((t) => t.id === id))
    show('agent')
  }
  function focusKind(k: Kind) {
    const t = page.tiles.find((t) => t.kind === k)
    if (t) open(t.id)
    else add(k)
  }
  function exportApp() {
    download(
      (app.code || 'app') + '.json',
      JSON.stringify(manifest(app, mode === 'Published' ? version : 0), null, 2),
      'application/json',
    )
  }
  function publish() {
    const issue = validate(app)
    if (issue || blocked || !stored) {
      notice(
        issue ||
          (blocked
            ? 'Reconnect live data before publishing.'
            : 'Browser storage unavailable. Export a manifest to save.'),
      )
      return
    }
    show('publish')
  }
  async function makeDraft(t: Template, source = page, metrics = data) {
    const result = await advise('draft', t.instruction, source, app, metrics, config.model, t)
    setDraft({ template: { ...t }, body: result.text })
    show('draft')
  }
  function draftFor(t: Template) {
    if (blocked) {
      notice('Live data is unavailable.')
      return
    }
    void perform(() => makeDraft(t))
  }
  function reviewItem(i: Priority) {
    setReview(i)
    show('review')
  }
  function run(action: Action) {
    if (blocked && action.steps[0]?.kind !== 'Refresh') {
      notice('Live data is unavailable. Refresh the gateway first.')
      return
    }
    void perform(async () => {
      let source = page,
        metrics = data
      const results: string[] = []
      for (const s of action.steps) {
        if (s.kind === 'Preserve') {
          preserve(source)
          results.push('Preserved ' + source.title)
        }
        if (s.kind === 'Navigate') {
          const next = app.pages.find((x) => x.id === s.value)
          if (!next) throw new Error('Choose a destination.')
          source = next
          navigate(next.id)
          results.push('Opened ' + source.title)
        }
        if (s.kind === 'Refresh') {
          metrics = app.live ? await loadMetrics() : example
          if (app.live) setLive(metrics)
          results.push('Refreshed ' + (app.live ? 'live' : 'sample') + ' metrics')
        }
        if (s.kind === 'Send command') {
          if (s.value === 'Draft update') {
            if (!app.templates.length) throw new Error('Create a communication template first.')
            await makeDraft(app.templates[0], source, metrics)
          }
          if (s.value === 'Review priorities') {
            const item = priorities(source, metrics)[0]
            if (!item) throw new Error('Add an agent first.')
            reviewItem(item)
          }
          if (s.value === 'Summarize page') {
            const r = await advise('summary', app.summaryPrompt, source, app, metrics, config.model)
            answer(r.text)
            show('reply')
          }
          results.push(s.value)
        }
      }
      notice(results.join(' · '))
    })
  }
  function toggleLive() {
    if (app.live) {
      update({ live: false })
      return
    }
    if (!config.live) {
      notice('No Fusion gateway configured. Mock data is still active.')
      return
    }
    void perform(async () => {
      const fresh = await loadMetrics()
      setLive(fresh)
      save((l) => ({
        ...l,
        projects: l.projects.map((p) =>
          p.app.id === app.id ? { ...p, app: { ...p.app, live: true } } : p,
        ),
      }))
    })
  }
  const close = () => show('')
  const dialogProps = { close }
  const hasRight = editing || (!blocked && (app.showComms || app.showPriority || app.actions.length > 0))
  const sidebar = editing ? 'settings' : 'actions'
  return (
    <main
      className={'studio ' + mode + (focus ? ' focused' : '') + (hasRight ? '' : ' noRight')}
      data-panel={panel}
    >
      <nav>
        <button className="brand" onClick={() => show('architecture')} title="Studio architecture">
          <i />
          AI Agent Studio
        </button>
        <span className="divider" />
        <button className="switcher" disabled={busy} onClick={() => show('history')}>
          {editing ? 'Agentic App Builder' : app.name}
          <ChevronDown />
        </button>
        {!editing && (
          <span className={'badge ' + (mode === 'Published' ? 'good' : '')}>
            {mode}
            {mode === 'Published' ? ' v' + version : ''}
          </span>
        )}
        <div className="navTools">
          <span className="saved" title="Saved on this device">
            <CloudCheck />
            {stored ? 'Saved' : 'Save unavailable'}
          </span>
          {editing ? (
            <button
              className="thin"
              title="Preview · Ctrl + Enter"
              onClick={() => switchMode('Preview')}
            >
              <Eye />
              Preview
            </button>
          ) : (
            <button className="thin" onClick={() => switchMode('Build')}>
              <Pencil />
              Edit
            </button>
          )}
          {mode !== 'Published' && (
            <button className="primary" disabled={busy} onClick={publish}>
              <Upload />
              Publish
            </button>
          )}
          <button
            className="avatar"
            title="My applications"
            disabled={busy}
            onClick={() => show('history')}
          >
            GH
          </button>
        </div>
      </nav>
      <div className="workarea">
        {panel && <button className="scrim" aria-label="Close panel" onClick={() => switchPanel('')} />}
        {editing && (
          <Chat
            chat={current.chat}
            send={(s) => void chat(s)}
            pending={busy}
            notice={notice}
            open={show}
            focus={focusKind}
            model={config.model}
          />
        )}
        <section className="workspace">
          <header className="toolbar">
            {editing && (
              <button
                className="icon compact"
                aria-label="Show Ask Oracle"
                onClick={() => switchPanel('chat')}
              >
                <PanelLeft />
              </button>
            )}
            <LayoutGrid />
            <h2>Workspace Canvas</h2>
            {editing && (
              <>
                <button
                  className="icon"
                  title="Undo"
                  disabled={!history.past.length}
                  onClick={() => undo()}
                >
                  <Undo2 />
                </button>
                <button
                  className="icon"
                  title="Redo"
                  disabled={!history.future.length}
                  onClick={() => undo(true)}
                >
                  <Redo2 />
                </button>
                <span className="divider" />
              </>
            )}
            <button
              className="icon zoom"
              title="Zoom out"
              disabled={zoom <= 70}
              onClick={() => scale(zoom - 10)}
            >
              <Minus />
            </button>
            <button className="zoom scale" title="Reset zoom" onClick={() => scale(100)}>
              {zoom}%
            </button>
            <button
              className="icon zoom"
              title="Zoom in"
              disabled={zoom >= 150}
              onClick={() => scale(zoom + 10)}
            >
              <Plus />
            </button>
            <span className="divider zoom" />
            <button
              className="icon"
              title={focus ? 'Exit focus' : 'Focus canvas'}
              onClick={() => expand(!focus)}
            >
              {focus ? <Minimize2 /> : <Maximize2 />}
            </button>
            {hasRight && (
              <button
                className="icon compact"
                aria-label={'Show ' + sidebar}
                onClick={() => switchPanel('side')}
              >
                <PanelRight />
              </button>
            )}
          </header>
          <div className="canvasScroll">
            <div className="canvas" style={{ zoom: zoom / 100 }}>
              {app.pages.length > 1 && (
                <div className="pageTabs">
                  {app.pages.map((p) => (
                    <button key={p.id} aria-pressed={p.id === page.id} onClick={() => navigate(p.id)}>
                      {p.title}
                    </button>
                  ))}
                </div>
              )}
              <div className="hero">
                <Wave />
                <h1>{page.title || 'Untitled page'}</h1>
                <p>{page.subtitle}</p>
              </div>
              {!editing && app.showAsk && (
                <Composer
                  send={ask}
                  pending={busy}
                  notice={notice}
                  placeholder="Ask Oracle about this page…"
                />
              )}
              {blocked ? (
                <p>Live data unavailable. Reconnect the Fusion gateway or switch to mock data.</p>
              ) : (
                <AgentDashboardTiles
                  page={page}
                  editing={editing}
                  data={data}
                  update={patch}
                  open={open}
                  add={() => show('add')}
                  ask={ask}
                  summaryText={summary.key === key ? summary.text : ''}
                />
              )}
            </div>
          </div>
        </section>
        {editing ? (
          <aside className="inspector">
            <header>
              <SlidersHorizontal />
              <h2>App Settings</h2>
              <button className="icon" title="Export manifest" onClick={exportApp}>
                <FileJson />
              </button>
            </header>
            <div className="tabs">
              {['Settings', 'Actions', 'Templates'].map((s) => (
                <button key={s} aria-pressed={s === tab} onClick={() => setTab(s)}>
                  {s}
                </button>
              ))}
            </div>
            <div className="editorScroll" key={app.id + tab}>
              {tab === 'Settings' ? (
                <Settings
                  app={app}
                  page={page}
                  update={update}
                  patch={patch}
                  navigate={navigate}
                  live={toggleLive}
                  configure={open}
                />
              ) : tab === 'Actions' ? (
                <>
                  <Actions app={app} update={update} run={run} />
                  {snapshot && (
                    <button
                      className="link restore"
                      onClick={() => {
                        if (!app.pages.some((p) => p.id === snapshot.id)) {
                          notice('The preserved page was deleted.')
                          return
                        }
                        update({ pages: app.pages.map((p) => (p.id === snapshot.id ? snapshot : p)) })
                        navigate(snapshot.id)
                      }}
                    >
                      Restore {snapshot.title}
                    </button>
                  )}
                </>
              ) : (
                <Templates app={app} update={update} draft={draftFor} />
              )}
            </div>
            <button className="dataSource" onClick={toggleLive}>
              <Database />
              {app.live ? 'Live Fusion data' : 'Mock data'}
              <span className={'light ' + (app.live ? 'online' : '')} />
              <Settings2 />
            </button>
          </aside>
        ) : (
          hasRight &&
          !blocked && (
            <RightPanel
              app={app}
              items={visible}
              review={reviewItem}
              decisions={decisions}
              draft={draftFor}
              run={run}
            />
          )
        )}
        {panel && (
          <button className="closePanel" aria-label="Hide panel" onClick={() => switchPanel('')}>
            <X />
          </button>
        )}
      </div>
      {dialog === 'new' && (
        <Modal title="New application" wide {...dialogProps}>
          <NewApp create={create} notice={notice} />
        </Modal>
      )}
      {dialog === 'history' && (
        <Modal title="My applications" {...dialogProps}>
          <button className="primary" onClick={() => show('new')}>
            <Plus />
            New application
          </button>
          {library.projects.map((p) => (
            <div className="row" key={p.app.id}>
              <button className="link" onClick={() => activate(p.app.id)}>
                {p.app.id === app.id && <Check />}
                {p.app.name || 'Untitled application'}
              </button>
              {p.released && (
                <button
                  className="thin"
                  onClick={() => {
                    activate(p.app.id)
                    switchMode('Published')
                  }}
                >
                  View v{p.version}
                </button>
              )}
            </div>
          ))}
          {/^https?:$/.test(location.protocol) && <a className="link" href="/#import-classic">Copy draft to Oracle AI Agent Studio</a>}
          <button className="thin" onClick={() => show('architecture')}>
            Studio architecture & connections
          </button>
        </Modal>
      )}
      {dialog === 'architecture' && (
        <Modal title="AI Agent Studio" {...dialogProps}>
          <Architecture config={config} />
          {/^https?:$/.test(location.protocol) && <a className="link" href="/#import-classic">Copy draft to Oracle AI Agent Studio</a>}
        </Modal>
      )}
      {dialog === 'add' && (
        <Modal title="Add section" {...dialogProps}>
          <Catalog add={add} summary={page.summary} />
        </Modal>
      )}
      {dialog === 'agent' && section && (
        <Modal title="Configure agent" {...dialogProps}>
          <p>
            {agents[section.kind].module} · {agents[section.kind].name}
          </p>
          <Field
            label="Section name"
            value={section.name}
            onChange={(name) => setSection({ ...section, name })}
          />
          <Field
            label="Agent prompt"
            rows={5}
            value={section.prompt}
            onChange={(prompt) => setSection({ ...section, prompt })}
          />
          <Toggle
            label="Span both columns"
            checked={section.wide}
            change={() => setSection({ ...section, wide: !section.wide })}
          />
          <div className="row">
            <button
              className="danger"
              onClick={() => {
                patch({ tiles: page.tiles.filter((t) => t.id !== section.id) })
                close()
              }}
            >
              <Trash2 />
              Remove
            </button>
            <button
              className="thin"
              onClick={() => {
                patch({
                  tiles: [...page.tiles, { ...section, id: newId(), name: section.name + ' copy' }],
                })
                close()
              }}
            >
              <Copy />
              Clone
            </button>
            <button
              className="primary"
              onClick={() => {
                patch({ tiles: page.tiles.map((t) => (t.id === section.id ? section : t)) })
                close()
              }}
            >
              Apply
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'summary' && (
        <Modal title="Summary" {...dialogProps}>
          <Field
            label="Summary prompt"
            rows={5}
            value={app.summaryPrompt}
            onChange={(summaryPrompt) => update({ summaryPrompt })}
          />
          <small>
            {config.model
              ? 'Generate a summary with GPT-OSS-120B.'
              : 'Template mode uses the highest risk and key figures. Custom prompts require the model endpoint.'}
          </small>
          <div className="row">
            <button
              className="danger"
              onClick={() => {
                patch({ summary: false })
                close()
              }}
            >
              Remove
            </button>
            <button
              className="primary"
              disabled={blocked}
              onClick={() => {
                close()
                void perform(async () => {
                  const r = await advise('summary', app.summaryPrompt, page, app, data, config.model)
                  summarize({ key, text: r.text })
                  notice('Summary updated.')
                })
              }}
            >
              <Sparkles />
              Generate summary
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'reply' && (
        <Modal title="Ask Oracle" {...dialogProps}>
          <p className="prose">{reply}</p>
        </Modal>
      )}
      {dialog === 'publish' && (
        <Modal title={'Publish version ' + (version + 1)} {...dialogProps}>
          <h3>{app.name}</h3>
          <p>
            {app.pages.length} page(s) · {app.pages.reduce((n, p) => n + p.tiles.length, 0)} agent(s) ·{' '}
            {app.live ? 'Live Fusion data' : 'Mock data'}
          </p>
          <p>Security roles · {app.roles.join(', ')}</p>
          <p>
            This saves a published version in this browser. Download the manifest to deploy it to a
            shared environment.
          </p>
          <div className="row">
            <button className="thin" onClick={exportApp}>
              <Download />
              Manifest
            </button>
            <button
              className="primary"
              onClick={() => {
                change({ released: app, version: version + 1 })
                switchMode('Published')
                notice('Published locally · v' + (version + 1))
              }}
            >
              Confirm publish
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'review' && review && (
        <Modal title="Review priority" {...dialogProps}>
          <h3>{review.risk ? review.title : review.name}</h3>
          <p>{review.value}</p>
          <p>Proposed action · {review.action}</p>
          <small>Record a local decision. Fusion records will remain unchanged.</small>
          <div className="row">
            {['Deferred', 'Approved'].map((s, i) => (
              <button
                className={i ? 'primary' : 'thin'}
                key={s}
                onClick={() => {
                  change({ decisions: { ...current.decisions, [decisionKey(review)]: s } })
                  logEvent('decision', review.kind)
                  close()
                }}
              >
                {i ? 'Approve' : 'Defer'}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'draft' && draft && (
        <Modal title={draft.template.name + ' · ' + draft.template.format} wide {...dialogProps}>
          <small>
            {config.model ? 'GPT-OSS-120B draft' : 'Local template draft'} · Review before sharing
          </small>
          {['Email', 'Text'].includes(draft.template.format) && (
            <Field
              label="Recipient"
              value={draft.template.recipient}
              onChange={(recipient) =>
                setDraft({ ...draft, template: { ...draft.template, recipient } })
              }
            />
          )}
          <Field
            label="Content"
            rows={10}
            value={draft.body}
            onChange={(body) => setDraft({ ...draft, body })}
          />
          <div className="row">
            <button
              className="thin"
              disabled={!draft.body.trim()}
              onClick={() =>
                void perform(async () => {
                  await exportDocument(draft.template, draft.body)
                  logEvent('export', 'studio')
                })
              }
            >
              <Download />
              Download{' '}
              {draft.template.format === 'Podcast'
                ? 'script'
                : draft.template.format === 'Email'
                  ? 'text'
                  : draft.template.format}
            </button>
            {['Email', 'Text'].includes(draft.template.format) && (
              <button
                className="primary"
                disabled={!draft.body.trim()}
                onClick={() => {
                  try {
                    handoff(draft.template, draft.body)
                    logEvent('dispatch', 'studio')
                  } catch {
                    notice('Enter a valid recipient first.')
                  }
                }}
              >
                Open {draft.template.format === 'Email' ? 'email' : 'messages'} app
              </button>
            )}
          </div>
        </Modal>
      )}
      {topDialog ? createPortal(feedback, topDialog) : feedback}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Studio />)
