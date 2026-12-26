import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Database, Plus, FileUp, ShoppingBag } from 'lucide-react'
import { edit, modal, set, notify, useStudio, audit } from './store'
import { makeWidget, type App, type Widget, agentNames } from './schema'
import {
  sourceSchema,
  orderBinding,
  fromFile,
  describeTable,
  numbers,
  displayValue,
  type Source,
  type TableBinding,
} from './source'
import { Window, Select, Field, TabBar } from './ui'

const choices = ['GitHub', 'Hugging Face', 'File', 'ORDS'] as const
const failure =
  'Unable to read the sample. Choose a CSV or JSON file with a header and short, simple fields.'
type Provider = (typeof choices)[number]

export function SampleTable({ data }: { data: Source }) {
  return (
    <div className="auto sampleTable">
      <table>
        <thead>
          <tr>
            {data.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v === null ? '—' : String(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function BoundTable({ binding: b }: { binding: TableBinding }) {
  const s = b.snapshot
  return (
    <>
      <small className="reference">
        {s.provider} · {s.reference}
      </small>
      {s.provider === 'GitHub' ? (
        <div className="orderDetail">
          <ShoppingBag />
          <strong>{describeTable(b)}</strong>
        </div>
      ) : (
        <div className="row">
          <b>{displayValue(b)}</b>
          <small>{b.operation === 'Count' ? 'Sample' : b.operation + ' · ' + b.measure}</small>
        </div>
      )}
      <SampleTable data={s} />
    </>
  )
}
export function BindingEditor({
  value,
  change,
}: {
  value: TableBinding
  change: (v: TableBinding) => void
}) {
  const fields = numbers(value.snapshot)
  return (
    <>
      <small className="reference">
        {value.snapshot.provider} · {value.snapshot.reference}
      </small>
      {value.snapshot.provider !== 'GitHub' && fields.length > 0 && (
        <>
          <Select
            title="Aggregation"
            options={['Count', 'Sum', 'Average'] as const}
            value={value.operation}
            change={(operation) => change({ ...value, operation, measure: value.measure || fields[0] })}
          />
          {value.operation !== 'Count' && (
            <Select
              title="Measure"
              options={fields}
              value={value.measure}
              change={(measure) => change({ ...value, measure })}
            />
          )}
        </>
      )}
    </>
  )
}
export function Sources({ app, offline }: { app: App; offline: boolean }) {
  const id = useStudio((s) => s.selected)
  const existing = app.widgets.find((w) => w.id === id && w.table)
  const [provider, choose] = useState<Provider>(
    () => choices.find((c) => useStudio.getState().modal === 'sources:' + c) ?? 'GitHub',
  )
  const [dataset, name] = useState('')
  const [config, group] = useState('default')
  const [split, partition] = useState('train')
  const [po, order] = useState('PO-1001')
  const [part, section] = useState<'header' | 'lines'>('header')
  const [agent, select] = useState<Widget['agent']>('Procurement')
  const [binding, bind] = useState<TableBinding>({
    ...orderBinding,
  })
  const [localError, fail] = useState('')
  const [visible, show] = useState(true)
  const load = useMutation({
    mutationFn: async (file?: File) => {
      if (file)
        return fromFile(file).catch(() => {
          throw Error(failure)
        })
      const r = await fetch('/api/fusion/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          ...(provider === 'ORDS'
            ? { po, part }
            : provider === 'Hugging Face'
              ? { dataset: dataset.trim(), config, split }
              : {}),
        }),
      })
      if (!r.headers.get('content-type')?.includes('application/json'))
        throw Error('Open the deployed Studio with its Python API or import a file.')
      const json = await r.json()
      if (!r.ok) throw Error(json.error || 'Connection failed.')
      return sourceSchema.parse(json)
    },
    onMutate: () => {
      show(false)
      fail('')
    },
    onSuccess: (snapshot) => {
      bind(
        snapshot.provider === 'GitHub'
          ? { ...orderBinding, snapshot }
          : { snapshot, measure: '', operation: 'Count' },
      )
      show(true)
    },
    onError: (e) => fail(e.message),
  })
  const reset = () => {
    show(false)
    fail('')
    load.reset()
  }
  function add(replace = false) {
    if (!visible || provider === 'ORDS' || binding.snapshot.provider !== provider) return
    const widget = makeWidget(
      agent,
      'Data Table',
      provider === 'GitHub' ? 'Purchase order · PO-1001' : binding.snapshot.reference.split(' · ')[0],
    )
    widget.span = 12
    widget.table = binding
    if (replace && existing) {
      widget.id = existing.id
      widget.height = existing.height
      widget.span = existing.span
    }
    edit({
      widgets: replace
        ? app.widgets.map((w) => (w.id === widget.id ? widget : w))
        : [widget, ...app.widgets],
    })
    set({ selected: widget.id })
    audit('Data sample bound', provider + ' · ' + binding.snapshot.rows.length + ' rows')
    modal()
    notify('Read-only snapshot added to draft')
    requestAnimationFrame(() =>
      document.querySelector('.canvas .selected')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  return (
    <Window title="Data sources" wide>
      <TabBar
        options={choices}
        value={provider}
        change={(v) => {
          reset()
          choose(v)
          if (v === 'GitHub') {
            bind(orderBinding)
            show(true)
          }
        }}
      />
      <div
        key={provider}
        className="stack"
        onChangeCapture={(event) => {
          if (provider !== 'File' && !(event.target instanceof HTMLButtonElement)) reset()
        }}
      >
        {provider === 'GitHub' && (
          <>
            <h3>fusion-agentic-app-mvp</h3>
            <p>
              Purchase order from the repository’s CallAPI file. The two ORDS examples define read
              endpoints. No line items were included.
            </p>
            <small>Snapshot · c1ae94f · USD · separate from retail totals</small>
          </>
        )}
        {provider === 'Hugging Face' && (
          <>
            <p>
              Read up to 25 rows and 8 scalar fields from a public dataset. Check the license before use.
            </p>
            <Field title="Dataset ID" value={dataset} change={name} placeholder="owner/dataset" />
            <div className="grid2">
              <Field title="Configuration" value={config} change={group} />
              <Field title="Split" value={split} change={partition} />
            </div>
          </>
        )}
        {provider === 'File' && (
          <>
            <p>
              Import an exported dataset from Hugging Face or a local table. Only the first 25 rows and 8
              simple columns are kept. Use non-sensitive data.
            </p>
            <label className="field">
              <span className="flex gap-2">
                <FileUp />
                CSV or JSON · 2 MB maximum
              </span>
              <input
                type="file"
                accept=".csv,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) load.mutate(f)
                  e.target.value = ''
                }}
              />
            </label>
          </>
        )}
        {provider === 'ORDS' && (
          <>
            <p>Read-only preview through the authorized server. Results are never saved to drafts.</p>
            <div className="grid2">
              <Field title="Purchase order" value={po} change={order} />
              <Select
                title="Resource"
                options={['header', 'lines'] as const}
                value={part}
                change={section}
              />
            </div>
            <code>
              GET /ords/fusion-agent/po/{po}
              {part === 'lines' ? '/lines' : ''}
            </code>
          </>
        )}
        {provider !== 'File' &&
          (!offline ? (
            <button
              className="btn"
              disabled={load.isPending || (provider === 'Hugging Face' && !dataset.trim())}
              onClick={() => load.mutate(undefined)}
            >
              <Database />
              {provider === 'GitHub' ? 'Reload snapshot' : 'Load preview'}
            </button>
          ) : (
            provider !== 'GitHub' && <p>Online API required. Use File to import an exported sample.</p>
          ))}
      </div>
      {load.isPending && <div className="skeleton" />}
      {localError && (
        <p className="danger" role="alert">
          {localError}
        </p>
      )}
      {visible && provider === binding.snapshot.provider && (
        <>
          <SampleTable data={binding.snapshot} />
          {provider !== 'ORDS' && (
            <>
              <small>
                Stored with this draft and included in its JSON export. Aggregates apply to sampled rows
                only.
              </small>
              <Select title="Bound agent" options={agentNames} value={agent} change={select} />
              <BindingEditor value={binding} change={bind} />
              <div className="row">
                {existing && (
                  <button className="btn" onClick={() => add(true)}>
                    Replace selected table
                  </button>
                )}
                <button className="btn primary" onClick={() => add()}>
                  <Plus />
                  Add to canvas
                </button>
              </div>
            </>
          )}
        </>
      )}
    </Window>
  )
}
