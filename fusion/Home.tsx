import { isWorkerRequest, workerNumber } from './worker-intent'
import { useState, useRef, useEffect } from 'react'
import {
  ArrowUp,
  ChevronDown,
  X,
  Users,
  Headset,
  Check,
  LayoutGrid,
  Workflow,
  Layers,
  StopCircle,
  Plus,
} from 'lucide-react'
import { useQuietMotion, usePaperMotion, revealStage } from './motion'
import { activate, go, modal, set, useStudio } from './store'
import { check, definition, sources } from './schema'
import { Logo } from './ui'
import { modules } from './Navigation'
import { ModuleDirectory } from './ModuleLayer'
import { Backdrop } from './Backdrop'
import { prepare, generationPlan, GenerationProgress } from './Generate'
import { tr, phrase, LanguagePicker } from './locale'
import { invoiceGraph } from './control'

const contexts = ['Applications', 'Workflows', 'Agent Teams'] as const
import { suggestions } from './suggestions'
export function Home() {
  const directory = useStudio((s) => s.moduleBrowser)
  const browse = (moduleBrowser: boolean) => set({ moduleBrowser })
  const [input, type] = useState(''),
    [choice, choose] = useState(''),
    [step, progress] = useState(-1),
    [error, fail] = useState('')
  const [context, scope] = useState<string>(contexts[0]),
    [menu, show] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const reduced = useQuietMotion()
  const scene = useRef<HTMLElement>(null)
  usePaperMotion(scene, !directory)
  const [name, rename] = useState(() => {
    try {
      return localStorage.getItem('studio.name') || 'Linh Trần'
    } catch {
      return 'Linh Trần'
    }
  })
  const [personal, edit] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const app = useStudio((s) => s.app)
  useEffect(() => () => abort.current?.abort(), [])
  const busy = step >= 0
  async function submit() {
    if (!input.trim() || busy) return
    if (isWorkerRequest(input)) {
      modal('team-management:' + workerNumber(input))
      type('')
      return
    }
    if (/team management|quản lý (nhóm|đội ngũ)|チーム管理|إدارة الفريق/i.test(input)) {
      go('management')
      return
    }
    const controller = new AbortController()
    abort.current = controller
    progress(0)
    fail('')
    show(false)
    try {
      const workflow =
        context === 'Workflows' ||
        /invoice inquiry|tra cứu hóa đơn|payables agent|請求書|استعلام عن الفاتورة/i.test(input)
      const agent = context === 'Agent Teams'
      const draft = prepare(input.trim(), workflow ? 'ERP' : 'All modules', sources[0])
      if (workflow) {
        const graph = invoiceGraph()
        if (/human approval|phê duyệt|duyệt thủ công|人による承認|موافقة بشرية/i.test(input)) {
          for (const n of graph.nodes) if (['lookup', 'format', 'done'].includes(n.id)) n.y += 102
          graph.nodes.splice(7, 0, {
            ...graph.nodes[0],
            id: 'review',
            title: 'Review inquiry',
            kind: 'Human Approval',
            setting: '',
            x: -25.5,
            y: 510,
          })
          graph.links.find((e) => e.target === 'lookup')!.target = 'review'
          graph.links.push({ source: 'review', target: 'lookup', port: 'next' })
        }
        draft.control = graph
        draft.name = 'Payables · Invoice Inquiry'
        draft.code = 'PAYABLES_INVOICE_INQUIRY'
        draft.askPrompt = 'Ask Oracle · Choose Payables Agent'
        draft.nodes[1].agent = 'Invoice'
        draft.nodes[1].title = 'Review payables'
        draft.widgets = [
          {
            ...draft.widgets[0],
            agent: 'Invoice',
            kind: 'Insight Card',
            binding: 'Financial',
            title: 'Payables overview',
            span: 12,
          },
        ]
      }
      for await (const n of generationPlan(draft, controller.signal)) {
        if (controller.signal.aborted) return
        progress(n)
        await revealStage(controller.signal, reduced)
      }
      if (controller.signal.aborted) return
      const result = definition.parse(draft)
      const problem = check(result)[0]
      if (problem) throw Error(problem)
      if (agent) {
        set({
          teamSearch: /learning|đào tạo|学習|التعلم/i.test(input)
            ? 'Learning'
            : /benefit|phúc lợi|福利|المزايا/i.test(input)
              ? 'Benefit'
              : '',
        })
        go('teams')
        return
      }
      activate(result, !workflow)
      if (workflow) go('designer')
    } catch (e) {
      if (!controller.signal.aborted) fail(e instanceof Error ? e.message : 'Try again.')
    } finally {
      if (abort.current === controller) progress(-1)
    }
  }
  if (directory)
    return (
      <ModuleDirectory
        close={() => browse(false)}
        items={modules.map(([screen, title, Glyph, description]) => ({
          title,
          description,
          icon: <Glyph />,
          onOpen: () => {
            browse(false)
            if (screen !== 'home') go(screen)
          },
        }))}
      />
    )
  return (
    <section
      ref={scene}
      className="startPage"
      onPointerMove={(e) => {
        if (!reduced && e.pointerType === 'mouse' && !e.currentTarget.hasAttribute('data-still')) {
          const art = e.currentTarget.querySelector<HTMLElement>('.paperArt')!
          art.style.setProperty('--px', Math.round((e.clientX / window.innerWidth - 0.5) * 14) + 'px')
          art.style.setProperty('--py', Math.round((e.clientY / window.innerHeight - 0.5) * 12) + 'px')
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          show(false)
          edit(false)
        }
      }}
    >
      <Backdrop />
      <header className="startHeader">
        <button
          className="openDirectory"
          disabled={busy}
          aria-label={tr('Browse modules')}
          title={tr('Browse modules')}
          onClick={() => browse(true)}
        >
          <LayoutGrid />
          <span>{tr('Browse modules')}</span>
        </button>
        <button onClick={() => go('apps')} title={tr('My applications')}>
          <Layers />
          {tr('My applications')}
        </button>
        <button className="startNew" onClick={() => go('generate')}>
          <Plus />
          {tr('New application')}
        </button>
      </header>
      <div className="introBody">
        <div className="introWelcome">
          {personal ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const value = String(new FormData(e.currentTarget).get('name')).trim()
                if (value) {
                  rename(value)
                  try {
                    localStorage.setItem('studio.name', value)
                  } catch {
                    /* Keep this preference for the current session. */
                  }
                  edit(false)
                }
              }}
            >
              <input
                name="name"
                aria-label={tr('Display name')}
                maxLength={36}
                defaultValue={name}
                autoFocus
              />
              <button aria-label={tr('Save display name')}>
                <Check />
              </button>
            </form>
          ) : (
            <button className="hello" title={tr('Edit display name')} onClick={() => edit(true)}>
              {phrase(
                'Hi ' + name + '!',
                'Xin chào, ' + name + '!',
                name + ' さん、こんにちは！',
                'مرحبًا، ' + name + '!',
              )}
            </button>
          )}
          <h1>{tr('What would you like to build?')}</h1>
        </div>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="composerInput">
            <label className="askLine" htmlFor="intent">
              <Logo />
            </label>
            <textarea
              ref={field}
              aria-label={tr('Build request')}
              disabled={busy}
              id="intent"
              value={input}
              rows={2}
              maxLength={2000}
              placeholder={tr(
                context === 'Workflows'
                  ? 'Describe an invoice inquiry workflow…'
                  : context === 'Agent Teams'
                    ? 'Find a learning or benefits assistant…'
                    : 'Describe the application you want to build…',
              )}
              onChange={(e) => {
                type(e.target.value)
                choose('')
                fail('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit()
                }
              }}
            />
          </div>
          <div className="composerTools">
            <div className="scopeBox">
              <button
                type="button"
                disabled={busy}
                className="scopeButton"
                aria-label={tr('Choose context')}
                aria-expanded={menu}
                onClick={() => show(!menu)}
              >
                {context === 'Workflows' ? (
                  <Workflow />
                ) : context === 'Agent Teams' ? (
                  <Users />
                ) : (
                  <LayoutGrid />
                )}
                {tr(context || 'Context')}
                <ChevronDown />
              </button>
              {context && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={tr('Clear context')}
                  onClick={() => {
                    scope('')
                    show(false)
                  }}
                >
                  <X />
                </button>
              )}
              {menu && (
                <div className="scopeMenu">
                  {contexts.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => {
                        scope(c)
                        show(false)
                        type('')
                        choose('')
                        field.current?.focus()
                      }}
                    >
                      {tr(c)}
                      {context === c && <Check />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {busy ? (
              <button
                type="button"
                className="sendIntent"
                aria-label={tr('Cancel generation')}
                onClick={() => {
                  abort.current?.abort()
                  progress(-1)
                }}
              >
                <StopCircle />
              </button>
            ) : (
              <button
                type="submit"
                className="sendIntent"
                aria-label={tr('Submit prompt')}
                disabled={!input.trim()}
              >
                <ArrowUp />
              </button>
            )}
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <GenerationProgress step={step} />
        ) : (
          <div className="startSuggestions">
            {(context === 'Workflows'
              ? [
                  [
                    'Invoice inquiry',
                    'Route a read-only invoice inquiry to the Payables Agent.',
                    Workflow,
                  ] as const,
                ]
              : context === 'Agent Teams'
                ? [
                    [
                      'Learning Creation Assistant',
                      'Find the Learning Creation Assistant.',
                      Users,
                    ] as const,
                    ['Benefit Policy Advisor', 'Find the Benefit Policy Advisor.', Headset] as const,
                  ]
                : suggestions
            ).map(([title, desc, Glyph], i) => (
              <button
                key={title}
                style={{ animationDelay: 0.08 + i * 0.045 + 's' }}
                aria-pressed={choice === title}
                onClick={() => {
                  choose(title)
                  type(tr('Build') + ' “' + tr(title) + '”. ' + tr(desc))
                  field.current?.focus()
                }}
              >
                <Glyph />
                {tr(title)}
              </button>
            ))}
          </div>
        )}
      </div>
      <footer>
        <button onClick={() => go('builder')}>
          {tr('Open')} {tr(app.name)}
        </button>
        <span>·</span>
        <LanguagePicker />
      </footer>
    </section>
  )
}
