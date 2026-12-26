import { useState } from 'react'
import { Background, Controls, ReactFlow, MarkerType } from '@xyflow/react'
import { Download, ArrowUpRight } from 'lucide-react'
import { download, offline, type Plan } from './client'
import '@xyflow/react/dist/style.css'

const layout: Record<string, [number, number]> = {
  start: [291, 0],
  inventory: [0, 108],
  contract: [194, 108],
  opportunity: [388, 108],
  policy: [582, 108],
  engine: [291, 226],
  recommendation: [291, 326],
  report: [141, 434],
  approval: [441, 434],
  record: [441, 536],
}

export default function Workflow({ p }: { p: Plan }) {
  const [selected, select] = useState('engine')
  const tasks = p.definition.workflow
  const task = tasks.find((t) => t.id === selected)!
  return (
    <div className="workflow-grid">
      <section className="card graph">
        <ReactFlow
          nodes={tasks.map((t) => ({
            id: t.id,
            data: { label: t.name },
            position: { x: layout[t.id][0], y: layout[t.id][1] },
            style: {
              width: 174,
              borderRadius: 10,
              padding: 14,
              fontSize: 13,
              fontWeight: 600,
              border: '1px solid ' + (selected === t.id ? '#7064dd' : '#d3d8e6'),
              background: selected === t.id ? '#efeeff' : 'white',
            },
          }))}
          edges={tasks.flatMap((t) =>
            t.parents.map((source) => ({
              id: source + t.id,
              source,
              target: t.id,
              type: 'smoothstep',
              markerEnd: { type: MarkerType.ArrowClosed },
              style: { stroke: '#9aa6c4', strokeWidth: 1.4 },
            })),
          )}
          fitView
          nodesDraggable={false}
          nodesConnectable={false}
          onNodeClick={(_, node) => select(node.id)}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </section>
      <section className="card workflow-details">
        <h2>{task.name}</h2>
        <p>{task.tool}</p>
        {Object.entries(p.definition.bindings)
          .filter(([key]) => task.tool.split(' + ').includes(key))
          .map(([key, b]) => (
            <div key={key}>
              <b>{b.service}</b>
              <p>{b.fields.join(', ')}</p>
              <small>
                {b.critical ? 'Required for calculation' : 'Fallback to zero points and block approval'}
              </small>
            </div>
          ))}
        {selected === 'policy' && (
          <p>
            {p.policy.minimum} {p.policy.shortage} {p.policy.priority}
          </p>
        )}
        {selected === 'engine' &&
          Object.entries(p.weights).map(([key, value]) => (
            <div className="flex justify-between capitalize" key={key}>
              {key}
              <b>{value}%</b>
            </div>
          ))}
        {selected === 'recommendation' && (
          <p>
            {p.rows[0].name} ranks first at {p.rows[0].score} points. {p.rows[0].reason}
          </p>
        )}
        {selected === 'start' && (
          <p>
            {p.source} · {p.sku} · {p.warehouse}
          </p>
        )}
        {selected === 'approval' && (
          <p>{p.status}. Approval requires all commitments to be covered and complete CX data.</p>
        )}
        {selected === 'record' && (
          <p>Decisions are stored in the DEV audit log. Fusion writeback is disabled.</p>
        )}
        {selected === 'report' && (
          <p>Export the current revision with its status and scenario totals from the top bar.</p>
        )}
        <button
          className="outline"
          onClick={() =>
            download(
              'data:application/json;charset=utf-8,' +
                encodeURIComponent(JSON.stringify(p.definition, null, 2)),
              'Smart-Allocation.json',
            )
          }
        >
          <Download />
          Download definition
        </button>
        {!offline && (
          <a className="text-link" href="/builder/">
            Open App Builder <ArrowUpRight />
          </a>
        )}
      </section>
    </div>
  )
}
