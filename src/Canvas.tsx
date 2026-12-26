import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  useViewport,
  type NodeProps,
  type Edge,
  type ReactFlowInstance,
} from '@xyflow/react'
import {
  Ellipsis,
  Minus,
  Plus,
  Scan,
  Maximize2,
  Minimize2,
  Undo2,
  Redo2,
  Pencil,
  CloudCheck,
  Workflow,
  Settings2,
  Trash2,
  Copy,
  Map,
  MousePointer2,
  Hand,
} from 'lucide-react'
import {
  newId,
  defaults,
  kinds,
  skills,
  step,
  stepWidth,
  stepHeight,
  type Agent,
  type Step,
  type Kind,
} from './workflow'
import { IconButton, SkillIcon } from './ui'

type CanvasProps = {
  agent: Agent
  selected?: string
  select: (id?: string) => void
  edit: (agent: Agent, group?: string) => void
  rename: () => void
  inspect: (id: string) => void
  undo?: () => void
  redo?: () => void
  wide: boolean
  toggleWide: () => void
  saved: boolean
  startDrag: () => void
  registerAdd: (fn: (kind: Kind) => void) => void
  complete: string[]
  waiting?: string
}
type Actions = {
  menu?: string
  open: (id?: string) => void
  configure: (id: string) => void
  duplicate: (node: Step) => void
  remove: (id: string) => void
  complete: string[]
  waiting?: string
}
const NodeActions = createContext<Actions | null>(null)

function StepCard({ id, data, selected, isConnectable }: NodeProps<Step>) {
  const actions = useContext(NodeActions)!
  const current = useReactFlow<Step>()
  const done = actions.complete.includes(id)
  const waiting = actions.waiting === id
  return (
    <div
      className={'step-card ' + (selected ? 'chosen ' : '') + (done ? 'done' : waiting ? 'waiting' : '')}
    >
      {data.kind !== 'trigger' && (
        <Handle type="target" isConnectable={isConnectable} position={Position.Top} />
      )}
      <div className="flex items-center gap-2.5">
        <SkillIcon kind={data.kind} />
        <div className="min-w-0">
          <h3>{skills[data.kind].name}</h3>
          <p className="truncate" title={data.label}>
            {waiting ? 'Awaiting approval' : data.label || 'Untitled step'}
          </p>
        </div>
      </div>
      <div className="node-more nodrag" onClick={(e) => e.stopPropagation()}>
        <IconButton
          label={'Options for ' + skills[data.kind].name}
          onClick={() => actions.open(actions.menu === id ? undefined : id)}
        >
          <Ellipsis size={17} />
        </IconButton>
        {actions.menu === id && (
          <div className="menu">
            <button onClick={() => actions.configure(id)}>
              <Settings2 />
              Configure
            </button>
            <button onClick={() => actions.duplicate(current.getNode(id)!)}>
              <Copy />
              Duplicate
            </button>
            <button className="danger" onClick={() => actions.remove(id)}>
              <Trash2 />
              Remove
            </button>
          </div>
        )}
      </div>
      {data.kind !== 'write' && (
        <Handle type="source" isConnectable={isConnectable} position={Position.Bottom} />
      )}
    </div>
  )
}
const nodeTypes = { step: StepCard }
const edgeDefaults = {
  type: 'smoothstep',
  pathOptions: { borderRadius: 18 },
  style: { stroke: '#799399', strokeWidth: 1.8 },
  markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15, color: '#799399' },
}
export function Canvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Graph {...props} />
    </ReactFlowProvider>
  )
}

function Graph({
  agent,
  edit,
  selected,
  select,
  inspect,
  undo,
  redo,
  wide,
  toggleWide,
  rename,
  saved,
  registerAdd,
  startDrag,
  complete,
  waiting,
}: CanvasProps) {
  const { nodes, edges } = agent
  const [menu, open] = useState<string>()
  const [hand, setHand] = useState(false)
  const [mini, setMini] = useState(true)
  const flow = useReactFlow<Step, Edge>()
  const { zoom } = useViewport()
  const surface = useRef<HTMLDivElement>(null)
  const fit = useCallback((view: ReactFlowInstance<Step, Edge>) => {
    const host = surface.current
    if (!host || !view.getNodes().length) return
    const bounds = view.getNodesBounds(view.getNodes())
    const width = host.clientWidth
    const height = host.clientHeight
    const scale = Math.max(
      0.22,
      Math.min(1.14, (width - (width < 410 ? 28 : 60)) / bounds.width, (height - 102) / bounds.height),
    )
    void view.setViewport({
      x: width / 2 - (bounds.x + bounds.width / 2) * scale,
      y: (height - 36) / 2 - (bounds.y + bounds.height / 2) * scale,
      zoom: scale,
    })
  }, [])
  useEffect(() => {
    const observer = new ResizeObserver(() => fit(flow))
    observer.observe(surface.current!)
    return () => observer.disconnect()
  }, [fit, flow])
  useEffect(() => {
    const clear = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('.node-more'))) open(undefined)
    }
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape') open(undefined)
      if (
        event.key === '0' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !(event.target as HTMLElement).matches('input,textarea,select')
      )
        fit(flow)
    }
    document.addEventListener('pointerdown', clear)
    window.addEventListener('keydown', shortcut)
    return () => {
      document.removeEventListener('pointerdown', clear)
      window.removeEventListener('keydown', shortcut)
    }
  }, [fit, flow])

  function insert(node: Step) {
    edit({ ...agent, nodes: [...nodes, node] })
    open(undefined)
    inspect(node.id)
    requestAnimationFrame(() => fit(flow))
  }
  function add(kind: Kind) {
    const y = nodes.length ? Math.max(...nodes.map((n) => n.position.y)) + 164 : 0
    insert(step(defaults(kind), 0, y, newId()))
  }
  useEffect(() => registerAdd(add))
  const actions: Actions = {
    menu,
    open,
    complete,
    waiting,
    configure: (id) => {
      open(undefined)
      inspect(id)
    },
    duplicate: (node) =>
      insert(step({ ...node.data }, node.position.x + stepWidth + 34, node.position.y, newId())),
    remove: (id) => {
      edit({
        ...agent,
        nodes: nodes.filter((n) => n.id !== id),
        edges: edges.filter((e) => e.source !== id && e.target !== id),
      })
      select(undefined)
      open(undefined)
    },
  }
  return (
    <section className="workspace flex min-w-0 flex-col">
      <div className="canvas-heading flex items-center gap-2">
        <h2 className="truncate" title={agent.name}>
          {agent.name}
        </h2>
        <IconButton label="Rename agent" onClick={rename}>
          <Pencil size={15} />
        </IconButton>
        <span
          className="saved inline-flex items-center gap-1.5"
          title={saved ? 'Saved in this browser' : 'Storage unavailable'}
        >
          <CloudCheck size={16} />
          {saved ? 'Saved' : 'Unsaved'}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!undo}>
            <Undo2 />
          </IconButton>
          <IconButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!redo}>
            <Redo2 />
          </IconButton>
          <span className="vline" />
          <IconButton label={wide ? 'Exit focus mode' : 'Focus canvas'} onClick={toggleWide}>
            {wide ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        </div>
      </div>
      <div
        className="surface relative min-h-0 flex-1"
        ref={surface}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(event) => {
          event.preventDefault()
          const kind = kinds.find((k) => k === event.dataTransfer.getData('application/fusion-skill'))
          if (!kind) return
          const pos = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
          insert(step(defaults(kind), pos.x - stepWidth / 2, pos.y - stepHeight / 2, newId()))
        }}
      >
        <NodeActions.Provider value={actions}>
          <ReactFlow<Step, Edge>
            nodes={nodes.map((node) => ({
              ...node,
              selected: node.id === selected,
              zIndex: node.id === menu ? 1002 : 0,
            }))}
            edges={edges}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={edgeDefaults}
            onInit={fit}
            nodesDraggable={!hand}
            nodesConnectable={!hand}
            onNodeClick={(_, node) => {
              if (!hand) inspect(node.id)
            }}
            onPaneClick={() => select(undefined)}
            onNodeDragStart={(_, node) => {
              startDrag()
              select(node.id)
            }}
            onEdgeClick={() => select(undefined)}
            onBeforeDelete={async (removal) => {
              if (document.querySelector('dialog[open]')) return false
              const deletedNodes = new Set(removal.nodes.map((n) => n.id))
              const deletedEdges = new Set(removal.edges.map((e) => e.id))
              edit({
                ...agent,
                nodes: nodes.filter((n) => !deletedNodes.has(n.id)),
                edges: edges.filter((e) => !deletedEdges.has(e.id)),
              })
              select(undefined)
              return false
            }}
            onNodesChange={(changes) => {
              const positions = changes.filter((c) => c.type === 'position')
              if (positions.length) edit({ ...agent, nodes: applyNodeChanges(positions, nodes) }, 'move')
            }}
            onEdgesChange={(changes) =>
              edit({ ...agent, edges: applyEdgeChanges(changes, edges) }, 'selection')
            }
            isValidConnection={(connection) => connection.source !== connection.target}
            onConnect={(connection) => edit({ ...agent, edges: addEdge(connection, edges) })}
            deleteKeyCode={['Backspace', 'Delete']}
            minZoom={0.2}
            maxZoom={2}
            elevateNodesOnSelect={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={19} size={1.15} color="#c5d1d5" />
            {mini && !!nodes.length && (
              <MiniMap
                pannable
                zoomable
                nodeBorderRadius={7}
                nodeColor={(n) => (n.id === selected ? '#138279' : '#aebfc6')}
                maskColor="rgba(227,236,239,.5)"
                maskStrokeColor="#98b6b9"
                maskStrokeWidth={2}
              />
            )}
          </ReactFlow>
        </NodeActions.Provider>
        {!nodes.length && (
          <div className="empty-graph">
            <Workflow size={34} />
            <h2>Start your workflow</h2>
            <p>Drag a skill here or add a trigger.</p>
            <button className="primary" onClick={() => add('trigger')}>
              <Plus />
              Add Trigger
            </button>
          </div>
        )}
        <div className="zoom-tools flex items-center">
          <IconButton label={hand ? 'Select nodes' : 'Pan canvas'} onClick={() => setHand(!hand)}>
            {hand ? <Hand /> : <MousePointer2 className="text-teal-700" fill="currentColor" />}
          </IconButton>
          <span className="vline" />
          <IconButton label="Zoom out" onClick={() => void flow.zoomOut()}>
            <Minus />
          </IconButton>
          <button className="percent" title="Reset zoom" onClick={() => void flow.zoomTo(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label="Zoom in" onClick={() => void flow.zoomIn()}>
            <Plus />
          </IconButton>
          <span className="vline" />
          <IconButton label="Fit view (0)" onClick={() => fit(flow)}>
            <Scan />
          </IconButton>
          <IconButton label="Toggle minimap" onClick={() => setMini(!mini)}>
            <Map />
          </IconButton>
        </div>
      </div>
    </section>
  )
}
