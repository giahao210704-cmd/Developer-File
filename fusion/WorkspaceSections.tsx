import { Pencil, Layers, Plus, Workflow, Send, Bot } from 'lucide-react'
import { useMemo } from 'react'
import { RenderWidget } from './Canvas'
import { type Business, t } from './business'
import { tr } from './locale'
import { businessFacts, canReadLayer, nativeIndex, pillar } from './systemLink'
import { snapshot, type Snapshot } from './retail'
import { go, modal, notify, runWorkflow, set, useStudio } from './store'
import { outreachFor, prepareOutreach, reason } from './framework'
import type { Widget } from './schema'

export function editSection(w?: Widget) {
  go('builder')
  set({ selected: w?.id ?? '', ...(w ? { agent: w.agent } : {}) })
  if (!w) modal('section')
}
export function WorkspaceSections({ b, all, data }: { b: Business; all: boolean; data?: Snapshot }) {
  const { app, domain } = b
  const role = useStudio((s) => s.role)
  const draft = useStudio((s) => s.app)
  const widgets = app.widgets.filter((w) => all || nativeIndex(app, domain, w) < 0)
  const facts = useMemo(
    () => businessFacts(domain, b.site, b.records, b.selected, b.buffer),
    [domain, b.site, b.records, b.selected, b.buffer],
  )
  const display = useMemo(
    () => ({ ...(data ?? snapshot(app.source)), business: facts }),
    [app.source, data, facts],
  )
  if (!widgets.length && !all) return null
  function draftMessage(w: Widget) {
    try {
      const message = prepareOutreach(app, w, reason(app, w, display, role))
      set({
        modal: 'message:review',
        review: { message, generated: outreachFor(app, w)?.mode === 'Agent-generated' },
      })
    } catch (e) {
      notify(e instanceof Error ? e.message : tr('Choose a communication'))
    }
  }
  return (
    <section
      className="workspaceSections"
      data-all={all}
      aria-label={t('Agent sections', 'Các mục tác tử')}
    >
      <header>
        <h2>
          {pillar[domain]} · {t('Agent sections', 'Các mục tác tử')}
        </h2>
        {b.canDesign !== false && draft.business === domain && (
          <button className="addLinkedSection" onClick={() => editSection()}>
            <Plus />
            <span>{tr('Add section')}</span>
          </button>
        )}
      </header>
      <div className="sectionGrid">
        {widgets.map((w) => {
          const agent = app.agents.find((a) => a.id === w.agent)!
          const action = app.actions?.find((a) => a.id === w.actionId)
          const readable = canReadLayer(app, w, role)
          const span = app.columns === 1 ? 12 : app.columns === 3 && w.span === 6 ? 4 : w.span
          const editable =
            b.canDesign !== false &&
            draft.business === domain &&
            draft.widgets.some((v) => v.id === w.id)
          const route = outreachFor(app, w)
          return (
            <article
              className="linkedSection"
              key={w.id}
              data-slot={w.id}
              data-widget-kind={w.kind}
              style={{ gridColumn: 'span ' + span, minHeight: Math.max(214, w.height) }}
            >
              <header>
                <div>
                  <h3>{tr(w.title)}</h3>
                  <small>
                    <Bot />
                    {tr(agent.name)} · {tr(w.kind)}
                  </small>
                </div>
                {editable && (
                  <button
                    title={tr('Edit in Builder')}
                    aria-label={tr('Edit in Builder') + ' · ' + w.title}
                    onClick={() => editSection(w)}
                  >
                    <Pencil />
                  </button>
                )}
              </header>
              <div
                className="sectionValue"
                role="region"
                tabIndex={0}
                aria-label={tr(w.title)}
                style={{ height: Math.max(100, w.height - 127) }}
              >
                <RenderWidget w={w} data={display} app={app} pick={b.pick} />
              </div>
              {readable && (
                <footer>
                  <button
                    title={tr('App framework')}
                    aria-label={tr('App framework') + ' · ' + w.title}
                    onClick={() => modal('framework:' + w.id)}
                  >
                    <Layers />
                  </button>
                  <button
                    disabled={!b.canStart || b.busy || !!b.error}
                    onClick={() => runWorkflow(false, app, w.actionId, w.id)}
                  >
                    <Workflow />
                    <span>{action?.name ?? tr('Run workflow')}</span>
                  </button>
                  {route && (
                    <button onClick={() => draftMessage(w)}>
                      <Send />
                      <span>{tr('Review draft')}</span>
                    </button>
                  )}
                </footer>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
