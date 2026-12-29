import type { App, Role, Widget } from './schema'
import { businessValue, type BusinessFacts } from './systemLink'
import { label, t } from './business'
import { locale, tr } from './locale'
import { reason } from './framework'
import { Plot } from './Plots'
import type { Snapshot } from './retail'
import { useStudio } from './store'

// Both Canvas > Data and the workspace consume the same selected business record.
export function BusinessValue({
  app,
  w,
  data,
  facts,
  role,
  pick,
}: {
  app: App
  w: Widget
  data: Snapshot
  facts: BusinessFacts
  role: Role
  pick?: (id: string) => void
}) {
  const logs = useStudio((s) => s.logs)
  const { primary, recommendation, contributors } = reason(app, w, data, role)
  const { record, domain, records, buffer, source } = facts
  const num = new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 })
  const current = (
    <div className="layerMetric">
      <b>{num.format(primary.value)}</b>
      <span>{primary.unit}</span>
    </div>
  )
  const flow = app.actions?.find((a) => a.id === w.actionId) ?? app
  const context = (
    <small>
      {source} · {domain === 'scm' ? record.id + ' · ' : ''}
      {label(record)}
    </small>
  )
  const series = [
    'Bar Chart',
    'Line Chart',
    'Area Chart',
    'Heatmap',
    'Donut Chart',
    'Forecast Chart',
    'Sankey',
  ].includes(w.kind)
  if (series)
    return (
      <div className="layerChart">
        {context}
        <Plot widget={w} data={data} />
      </div>
    )
  if (w.kind === 'Workflow Flow')
    return (
      <ol className="linkedFlow">
        {flow.nodes.map((node) => (
          <li key={node.id}>{node.title}</li>
        ))}
      </ol>
    )
  if (w.kind === 'Change List' || w.kind === 'Timeline') {
    const history = logs.filter((l) => l.appId === app.id)
    return (
      <div className="layerRows">
        {history.length
          ? history.map((row, i) => (
              <p key={i}>
                {row.title} · {row.detail}
              </p>
            ))
          : tr('No changes')}
      </div>
    )
  }
  if (['Data Table', 'Record List', 'Priority List', 'Multicard'].includes(w.kind)) {
    return (
      <div className="layerRows" role="list" aria-label={w.title}>
        {records.map((r) => {
          const metric = businessValue(domain, r, buffer)
          const content = (
            <>
              <span>
                {domain === 'scm' ? r.id + ' · ' : ''}
                {label(r)}
              </span>
              <strong>
                {num.format(metric.value)} {metric.unit}
              </strong>
            </>
          )
          return (
            <div key={r.id} role="listitem" data-current={r.id === record.id}>
              {pick ? (
                <button aria-pressed={r.id === record.id} onClick={() => pick(r.id)}>
                  {content}
                </button>
              ) : (
                <span>{content}</span>
              )}
            </div>
          )
        })}
      </div>
    )
  }
  if (w.kind === 'Message List' || w.kind === 'Artifacts Review')
    return (
      <div className="layerRows">
        <p>{primary.insight}</p>
        {app.comms
          .filter((c) => !c.applicable?.length || c.applicable.includes(w.agent))
          .map((c) => (
            <p key={c.id}>
              {c.title} · {tr(c.channel)}
            </p>
          ))}
      </div>
    )
  return (
    <div className="layerText">
      {context}
      {['KPI Card', 'Record Detail', 'Progress Tracker', 'Approval Card', 'Action Panel'].includes(
        w.kind,
      ) ? (
        current
      ) : (
        <p>{primary.insight}</p>
      )}
      {w.kind === 'Record Detail' && domain === 'scm' && (
        <p>
          {t('On hand', 'Tồn kho')} {record.stock} / {record.target}
        </p>
      )}
      {w.kind === 'Record Detail' && domain === 'cx' && (
        <p>
          {t('Probability', 'Xác suất')} {record.probability}%
        </p>
      )}
      {w.kind === 'Progress Tracker' && domain === 'scm' && (
        <progress max={record.target || 1} value={record.stock} />
      )}
      {contributors.map((o) => (
        <small key={o.agent}>{o.insight}</small>
      ))}
      {w.kind !== 'KPI Card' && <small>{recommendation}</small>}
    </div>
  )
}
