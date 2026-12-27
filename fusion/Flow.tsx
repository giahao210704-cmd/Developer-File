import { tr } from './locale'
import { useState, useMemo, useEffect } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { Play, Plus, History, Copy, Trash2, Unplug, ArrowLeft } from 'lucide-react'
import {
  type App,
  type Step,
  steps,
  destinations,
  roles,
  agentNames,
  uid,
  makeNode,
  ordered,
} from './schema'
import { go, modal, edit, useStudio, runWorkflow, notify, set } from './store'
import { Field, Icon, Select, Toggle, Window } from './ui'
import { evaluateInput, readRetail } from './retail'
import { governedAction, reason } from './framework'
import { glyph } from './NodeGlyph'
import { useQuietMotion } from './motion'
const actionSize = { width: 198, height: 60 }
type CardNode = Node<Step & { active: boolean; done: boolean }, 'card'>
function NodeCard({ data, selected }: NodeProps<CardNode>) {
  const I = glyph[data.type]
  return (
    <div
      className={
        'flowCard ' +
        (selected ? 'selected ' : '') +
        (data.active ? 'executing' : '') +
        (data.done ? 'complete' : '')
      }
    >
      {data.type !== 'Trigger' && <Handle type="target" position={Position.Left} />}
      <b className={'stepIcon ' + data.type.split(' ')[0]}>
        <I />
      </b>
      <span>
        <strong title={tr(data.title)}>{tr(data.title)}</strong>
        <small>{tr(data.type)}</small>
      </span>
      <Handle type="source" position={Position.Right} />
    </div>
  )
}
const nodeTypes = { card: NodeCard }
function Graph({ app }: { app: App }) {
  const quiet = useQuietMotion()
  const { selected, lastRun, role, modal: dialog } = useStudio()
  const n = app.nodes.find((n) => n.id === selected)
  const [failure, fail] = useState(false)
  const [positions, pos] = useState<Record<string, { x: number; y: number }>>({})
  const { fitView } = useReactFlow()
  useEffect(() => {
    const frame = requestAnimationFrame(() => void fitView({ padding: 0.12 }))
    return () => cancelAnimationFrame(frame)
  }, [fitView, app.nodes.length])
  const run = lastRun?.appId === app.id ? lastRun : undefined
  const nodes: CardNode[] = useMemo(
    () =>
      app.nodes.map((n) => {
        const idx = run?.flow.findIndex((s) => s.id === n.id) ?? -1
        return {
          id: n.id,
          ...actionSize,
          measured: actionSize,
          data: {
            ...n,
            active: idx === run?.index && ['Running', 'Approval'].includes(run.status),
            done: idx >= 0 && idx < (run?.index ?? 0),
          },
          position: positions[n.id] || { x: n.x, y: n.y },
          type: 'card',
          selected: selected === n.id,
        }
      }),
    [app.nodes, run, positions, selected],
  )
  const patch = (id: string, p: Partial<Step>) =>
    edit({ nodes: app.nodes.map((n) => (n.id === id ? { ...n, ...p } : n)) })
  function add(k: Step['type'], duplicate?: Step) {
    const last = app.nodes.at(-1)
    const newNode = {
      ...(duplicate || makeNode(k, app.nodes.length)),
      id: uid(),
      x: last ? last.x + 232 : 50,
      y: last?.y || 170,
    }
    edit({
      nodes: app.nodes.concat(newNode),
      edges:
        last && k !== 'Trigger' && !app.edges.some((e) => e.source === last.id)
          ? [...app.edges, { id: uid(), source: last.id, target: newNode.id }]
          : app.edges,
    })
    set({ selected: newNode.id })
    modal()
  }
  async function test(n: Step) {
    try {
      const data = await readRetail(app.source)
      if (n.type === 'Agent' || n.type === 'LLM') {
        notify(evaluateInput(app, n, data, role).insight)
        return
      }
      if (n.type === 'Preserve') {
        if (!app.widgets.length) throw Error('Select an agent slot.')
        notify(reason(app, app.widgets[0], data, role).primary.insight)
        return
      }
      if (n.type === 'Navigate') {
        notify(tr('Navigate') + ' · ' + tr(n.destination ?? 'Widget'))
        return
      }
      if (n.type === 'Refresh') {
        set({ refreshed: data })
        notify(tr('Snapshot refreshed'))
        return
      }
      if (n.type === 'Command') {
        ordered(app)
        notify(tr('Approval') + ' · ' + tr(n.command))
        return
      }
      if (n.type === 'Condition') {
        const list = ordered(app)
        const previous = list
          .slice(
            0,
            list.findIndex((s) => s.id === n.id),
          )
          .reverse()
          .find((s) => s.type === 'Agent' || s.type === 'LLM')
        const value = previous ? evaluateInput(app, previous, data, role).value : 0
        notify(value + ' ≥ ' + n.threshold + ' · ' + (value >= n.threshold ? 'Continue' : 'Skip'))
        return
      }
      notify(
        n.type === 'Trigger'
          ? n.trigger + ' trigger ready'
          : n.type === 'Approval'
            ? 'Requires ' + n.role + ' approval'
            : 'Simulated · ' + n.command,
      )
    } catch (e) {
      notify(String(e))
    }
  }
  return (
    <div className="flowPage">
      <div className="panelTitle">
        <button className="link" onClick={() => go('builder')}>
          <ArrowLeft />
          {tr('Builder')}
        </button>
        <h3>{tr('Action Editor')}</h3>
        <button className="btn" onClick={() => modal('actions')}>
          {tr('Saved actions')}
        </button>
        <Icon i={History} name="Execution history" on={() => modal('history')} />
        <button className="btn" onClick={() => modal('node')}>
          <Plus />
          {tr('Add node')}
        </button>
        <button className="btn primary" onClick={() => runWorkflow(failure)}>
          <Play />
          {tr(run?.status === 'Approval' ? 'Review run' : 'Run test')}
        </button>
      </div>
      <div className="flowBody">
        <div className="graph">
          <ReactFlow<CardNode>
            proOptions={{ hideAttribution: true }}
            fitView
            colorMode="dark"
            nodes={nodes}
            nodeTypes={nodeTypes}
            edges={app.edges.map((e) => ({
              ...e,
              animated: !quiet && run?.status === 'Running' && run.flow[run.index]?.id === e.target,
              style: { stroke: '#49c7ba', strokeWidth: 2 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#49c7ba' },
            }))}
            onNodesChange={(changes) => {
              for (const c of changes)
                if (c.type === 'position' && c.position) {
                  const point = c.position
                  if (c.dragging) pos((old) => ({ ...old, [c.id]: point }))
                  else if (c.dragging === undefined) patch(c.id, point)
                }
            }}
            onNodeDragStop={(_, node) => {
              patch(node.id, node.position)
              pos({})
            }}
            onNodeClick={(_, node) => set({ selected: node.id })}
            onPaneClick={() => set({ selected: '' })}
            onConnect={({ source, target }) => {
              if (
                source !== target &&
                !app.edges.some((e) => e.target === target || e.source === source)
              )
                edit({ edges: [...app.edges, { id: uid(), source, target }] })
              else notify('Disconnect the existing edge first.')
            }}
            onEdgeDoubleClick={(_, edge) => edit({ edges: app.edges.filter((e) => e.id !== edge.id) })}
            deleteKeyCode={null}
            minZoom={0.25}
            maxZoom={1.6}
          >
            <Controls showInteractive={false} />
            <Background gap={18} color="#47616c" />
          </ReactFlow>
          <div className="graphHelp">Drag ports to connect · Double-click an edge to remove it</div>
        </div>
        <aside className="surface auto">
          <div className="fields stack">
            {n ? (
              <>
                <div className="row">
                  <h3>{n.type}</h3>
                  <Icon name="Duplicate node" i={Copy} on={() => add(n.type, n)} />
                </div>
                <Field
                  title="Node name"
                  value={tr(n.title)}
                  change={(title) => patch(n.id, { title })}
                />
                <Select
                  title="Node type"
                  options={steps}
                  value={n.type}
                  change={(type) => patch(n.id, { type })}
                />
                {n.type === 'Trigger' && (
                  <>
                    <Select
                      title="Start when"
                      value={n.trigger}
                      options={['Manual', 'Schedule', 'Low stock']}
                      change={(trigger) => patch(n.id, { trigger })}
                    />
                    {n.trigger === 'Schedule' && (
                      <label>
                        Daily · Asia/Ho_Chi_Minh
                        <input
                          type="time"
                          value={app.schedule}
                          onChange={(e) => edit({ schedule: e.target.value })}
                        />
                      </label>
                    )}
                  </>
                )}
                {(n.type === 'Agent' || n.type === 'LLM') && (
                  <>
                    {n.type === 'LLM' && (
                      <small>
                        {app.agents.find((a) => a.id === n.agent)?.model} · {tr('DEV preset')}
                      </small>
                    )}
                    <Select
                      title="Agent"
                      value={n.agent}
                      options={agentNames}
                      change={(agent) => patch(n.id, { agent, inputWidget: undefined })}
                    />
                    <label className="field">
                      {tr('Input source')}
                      <select
                        value={n.inputWidget || ''}
                        onChange={(e) => patch(n.id, { inputWidget: e.target.value || undefined })}
                      >
                        <option value="">Retail sample · {app.source}</option>
                        {app.widgets
                          .filter((w) => w.agent === n.agent && w.table)
                          .map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.title} · {w.table!.operation} {w.table!.measure}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      className="link"
                      onClick={() => {
                        set({ agent: n.agent })
                        go('agents')
                      }}
                    >
                      Open agent
                    </button>
                  </>
                )}
                {n.type === 'Condition' && (
                  <label>
                    Continue when metric ≥
                    <input
                      type="number"
                      min={0}
                      value={n.threshold}
                      onChange={(e) => patch(n.id, { threshold: Number(e.target.value) })}
                    />
                  </label>
                )}
                {n.type === 'Approval' && (
                  <Select
                    title="Reviewer role"
                    options={roles}
                    value={n.role}
                    change={(role) => patch(n.id, { role })}
                  />
                )}
                {n.type === 'Navigate' && (
                  <Select
                    title="Destination"
                    options={destinations}
                    value={n.destination ?? 'Widget'}
                    change={(destination) =>
                      patch(n.id, { destination, title: tr('Navigate') + ' · ' + tr(destination) })
                    }
                  />
                )}
                {(n.type === 'API action' || n.type === 'Command') && (
                  <>
                    <Select
                      title="Command"
                      value={n.command}
                      options={['Draft transfer', 'Request staffing', 'Prepare brief']}
                      change={(command) => patch(n.id, { command, title: command })}
                    />
                    {n.type === 'API action' && (
                      <label>
                        {tr('Retries')}
                        <input
                          type="number"
                          min="0"
                          max="3"
                          value={n.retry}
                          onChange={(e) => patch(n.id, { retry: Number(e.target.value) })}
                        />
                      </label>
                    )}
                  </>
                )}
                <button className="btn" onClick={() => test(n)}>
                  <Play />
                  {tr('Test node')}
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    edit({ edges: app.edges.filter((e) => e.source !== n.id && e.target !== n.id) })
                  }
                >
                  <Unplug />
                  Disconnect
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    const before = app.edges.find((e) => e.target === n.id),
                      after = app.edges.find((e) => e.source === n.id)
                    const edges = app.edges.filter((e) => e.source !== n.id && e.target !== n.id)
                    if (before && after)
                      edges.push({ id: uid(), source: before.source, target: after.target })
                    edit({ nodes: app.nodes.filter((a) => a.id !== n.id), edges })
                    set({ selected: '' })
                  }}
                >
                  <Trash2 />
                  {tr('Remove node')}
                </button>
              </>
            ) : (
              <>
                <h3>{tr('Workflow steps')}</h3>
                <button
                  className="btn"
                  onClick={() => {
                    const { nodes, edges } = governedAction('Review', role)
                    edit({ nodes, edges })
                  }}
                >
                  <Plus />
                  {tr('Use governed workflow')}
                </button>
                {app.nodes.map((n) => (
                  <button key={n.id} className="record" onClick={() => set({ selected: n.id })}>
                    {tr(n.title)}
                    <small>{n.type}</small>
                  </button>
                ))}
                {!app.nodes.length && <p>Start with a trigger.</p>}
              </>
            )}
            <hr />
            <Toggle title="Simulate API failure" value={failure} change={fail} />
            <small>
              Test with synthetic data. API commands need a preceding approval. A false condition stops
              execution.
            </small>
            {run && (
              <button className="btn" onClick={() => modal('run')}>
                Last run · {run.status}
              </button>
            )}
          </div>
        </aside>
      </div>
      {dialog === 'actions' && <SavedActions app={app} />}
      {dialog === 'node' && (
        <Window title="Add node">
          {steps.map((k) => {
            const I = glyph[k]
            return (
              <button className="option" key={k} onClick={() => add(k)}>
                <I />
                {k}
              </button>
            )
          })}
        </Window>
      )}
    </div>
  )
}
function SavedActions({ app }: { app: App }) {
  const [name, rename] = useState('')
  const [error, fail] = useState('')
  const actions = app.actions ?? []
  function saveAction() {
    try {
      ordered(app)
      if (!name.trim()) throw Error('Enter an action name.')
      if (actions.some((a) => a.name === name.trim())) throw Error('Choose a unique action name.')
      edit({
        actions: [
          ...actions,
          {
            id: uid(),
            name: name.trim(),
            nodes: structuredClone(app.nodes),
            edges: structuredClone(app.edges),
          },
        ],
      })
      modal()
      notify('Saved. Bind this action in Widget Settings.')
    } catch (e) {
      fail(String(e))
    }
  }
  return (
    <Window title="Reusable actions" wide>
      <p>Save a copy of this workflow. Invoke it from an agent slot or reuse its steps in the editor.</p>
      <Field title="Action name" value={name} change={rename} />
      <button className="btn primary" onClick={saveAction}>
        {tr('Save as action')}
      </button>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      {actions.map((a) => (
        <div key={a.id} className="row">
          <strong>{a.name}</strong>
          <small>
            {a.nodes.length} {tr('steps')}
          </small>
          <button
            className="btn"
            onClick={() => {
              edit({ nodes: structuredClone(a.nodes), edges: structuredClone(a.edges) })
              set({ selected: '' })
              modal()
            }}
          >
            Load copy
          </button>
          <Icon name={'Run ' + a.name} i={Play} on={() => runWorkflow(false, app, a.id)} />
          <Icon
            name={'Remove ' + a.name}
            i={Trash2}
            on={() =>
              edit({
                actions: actions.filter((s) => s.id !== a.id),
                widgets: app.widgets.map((w) =>
                  w.actionId === a.id ? { ...w, actionId: undefined } : w,
                ),
              })
            }
          />
        </div>
      ))}
    </Window>
  )
}
export function Flow({ app }: { app: App }) {
  return (
    <ReactFlowProvider>
      <Graph app={app} />
    </ReactFlowProvider>
  )
}
