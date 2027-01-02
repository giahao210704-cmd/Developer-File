import { useEffect, useRef, useState, useMemo, type ComponentType } from 'react'
import { getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ArrowUpDown, Search, ChevronRight, CircleAlert, CircleCheck, Clock3 } from 'lucide-react'
import { init, use as register } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { TooltipComponent, GridComponent } from 'echarts/components'
import { LineChart, BarChart, PieChart, SankeyChart } from 'echarts/charts'
import { timing, useQuietMotion } from '../motion'
import { t } from '../business'
import { keywords } from '../areaData'
import { type Panel, type Point, type Definition, fmt, entry, title, sourceLabel } from './registry'

register([SVGRenderer, LineChart, BarChart, PieChart, SankeyChart, GridComponent, TooltipComponent])
type Props = { panel: Panel; def: Definition; select: (p: Point) => void; comparison?: string }
const value = (p: Props, x: number) => fmt(x, p.def.config.unit)
export const status = (x: Point) =>
  x.status === 'alert'
    ? t('Review', 'Cần xem')
    : x.status === 'pending'
      ? t('Pending', 'Đang chờ')
      : t('On track', 'Ổn định')
function CardWidget(props: Props) {
  const { panel, select } = props
  const points = panel.points
  const last = points.at(-1)!
  const prev = points.at(-2)
  const change = prev?.value ? ((last.value - prev.value) / Math.abs(prev.value)) * 100 : undefined
  const values = points.map((p) => p.value),
    lo = Math.min(...values),
    hi = Math.max(...values)
  const line = values
    .map((v, i) =>
      [2 + (136 * i) / Math.max(1, values.length - 1), 32 - (26 * (v - lo)) / (hi - lo || 1)].join(','),
    )
    .join(' ')
  return (
    <button className="weCard" onClick={() => select(last)}>
      <strong>{value(props, last.value)}</strong>
      <div>
        <span>
          {change !== undefined
            ? (change > 0 ? '+' : '') + fmt(Number(change.toFixed(1)), '%')
            : last.label}
        </span>
        {points.length > 1 && (
          <svg viewBox="0 0 142 38" aria-hidden="true">
            <polygon fill="currentColor" opacity=".11" points={'2,37 ' + line + ' 138,37'} />
            <polyline
              points={line}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>
    </button>
  )
}

function Graph({ panel, def, select, comparison }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const instance = useRef<ReturnType<typeof init> | null>(null)
  const quiet = useQuietMotion()
  const isFlow = panel.patternId === 'sankeyWidget'
  const pie = def.config.chartType === 'pie'
  const points = panel.points
  const second = points.some((p) => p.baseline !== undefined)
  const legend = pie
    ? points.map((p) => p.label)
    : second
      ? [title(def), comparison ?? t('Plan', 'Kế hoạch')]
      : []
  useEffect(() => {
    const el = ref.current!
    const chart = init(el, undefined, { renderer: 'svg' })
    instance.current = chart
    const observer = new ResizeObserver(() => {
      if (
        el.clientWidth &&
        el.clientHeight &&
        (el.clientWidth !== chart.getWidth() || el.clientHeight !== chart.getHeight())
      )
        chart.resize()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [])
  useEffect(() => {
    const chart = instance.current!
    const style = getComputedStyle(ref.current!)
    const color = ['--wa', '--wb', '--wc', '--wd', '--we', '--wf'].map((x) =>
      style.getPropertyValue(x).trim(),
    )
    const ink = style.color
    const base = {
      color,
      animation: !quiet,
      animationDuration: timing.chart * 1000,
      animationDurationUpdate: timing.chart * 1000,
      textStyle: { fontFamily: 'Inter Variable, sans-serif', color: ink },
      tooltip: {
        trigger: pie || isFlow ? 'item' : 'axis',
        renderMode: 'richText',
        confine: true,
        transitionDuration: 0,
        valueFormatter: (v: number) => fmt(v, def.config.unit),
      },
    }
    const axis = {
      axisTick: { show: false },
      axisLabel: { color: ink, fontSize: 11, hideOverlap: true },
      axisLine: { show: false },
    }
    const nodes = Array.from(new Set(points.flatMap((p) => [p.label, p.target!])))
    const line = (name: string, data: (number | undefined)[], i: number) => ({
      type: def.config.chartType ?? 'line',
      name,
      data,
      barMaxWidth: 36,
      itemStyle: { borderRadius: [4, 4, 0, 0] },
      smooth: 0.24,
      symbol: 'circle',
      symbolSize: 7,
      lineStyle: { width: 2.6, type: i ? 'dashed' : 'solid' },
      areaStyle: i ? undefined : { opacity: 0.075 },
    })
    chart.setOption(
      {
        ...base,
        ...(isFlow
          ? {
              series: [
                {
                  type: 'sankey',
                  left: 4,
                  top: 12,
                  bottom: 8,
                  right: 8,
                  nodeGap: 20,
                  nodeWidth: 10,
                  draggable: false,
                  emphasis: { focus: 'adjacency' },
                  data: nodes.map((name, i) => ({
                    name,
                    itemStyle: { color: color[i % color.length] },
                    label: { position: points.some((p) => p.label === name) ? 'right' : 'left' },
                  })),
                  links: points.map((p) => ({ source: p.label, target: p.target, value: p.value })),
                  label: { show: nodes.length < 7 && chart.getWidth() > 360, color: ink, fontSize: 11 },
                  lineStyle: { color: 'gradient', opacity: 0.42 },
                },
              ],
            }
          : pie
            ? {
                series: [
                  {
                    type: 'pie',
                    radius: ['54%', '85%'],
                    label: { show: false },
                    data: points.map((p) => ({ name: p.label, value: p.value })),
                  },
                ],
              }
            : {
                grid: { left: 6, right: 12, bottom: 4, top: 22, containLabel: true },
                xAxis: {
                  ...axis,
                  type: 'category',
                  boundaryGap: def.config.chartType === 'bar',
                  data: points.map((p) => p.label),
                },
                yAxis: {
                  ...axis,
                  type: 'value',
                  scale: true,
                  splitNumber: 4,
                  axisLabel: { ...axis.axisLabel, formatter: (n: number) => fmt(n, def.config.unit) },
                  splitLine: { lineStyle: { color: ink, opacity: 0.14, type: 'dashed' } },
                },
                series: [
                  line(
                    title(def),
                    points.map((p) => p.value),
                    0,
                  ),
                  ...(second
                    ? [
                        line(
                          comparison ?? t('Plan', 'Kế hoạch'),
                          points.map((p) => p.baseline),
                          1,
                        ),
                      ]
                    : []),
                ],
              }),
      },
      { notMerge: false, replaceMerge: ['series'] },
    )
  }, [points, quiet, def, comparison, isFlow, pie, second])
  useEffect(() => {
    const chart = instance.current!
    chart.on('click', (event) => {
      const p =
        isFlow && event.dataType === 'node'
          ? points.find((p) => p.label === event.name || p.target === event.name)
          : points[event.dataIndex]
      if (p) select(p)
    })
    return () => {
      chart.off('click')
    }
  }, [points, select, isFlow])
  return (
    <div className="weGraph">
      {legend.length > 0 && (
        <div className="weLegend">
          {legend.map((v, i) => (
            <span key={i}>
              <i style={{ background: 'var(--w' + 'abcdef'[i % 6] + ')' }} />
              {v}
            </span>
          ))}
        </div>
      )}
      <div className="wePlot" ref={ref} aria-label={title(def)} role="img" />
      {isFlow && (
        <div className="weFlow">
          {points.map((p, i) => (
            <button key={i} onClick={() => select(p)}>
              {p.label} → {p.target} <b>{fmt(p.value, def.config.unit)}</b>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function ChartWidget(props: Props) {
  return <Graph {...props} />
}
function SankeyWidget(props: Props) {
  return <Graph {...props} />
}

function MessageListWidget(props: Props) {
  return (
    <div className="weList">
      {props.panel.points.map((p, i) => {
        const Icon = p.status === 'alert' ? CircleAlert : p.status === 'ok' ? CircleCheck : Clock3
        return (
          <button key={i} onClick={() => props.select(p)}>
            <Icon size={16} data-severity={p.status} />
            <span>{p.label}</span>
            <b>{value(props, p.value)}</b>
            <ChevronRight size={15} />
          </button>
        )
      })}
    </div>
  )
}
function ChangeListWidget(props: Props) {
  return (
    <div className="weCompare">
      <div>
        <span />
        {props.panel.widgetId.endsWith('reorder_point')
          ? t('Target', 'Định mức')
          : t('Plan', 'Kế hoạch')}
        <span>{t('Actual', 'Thực tế')}</span>
        <span>{t('Change', 'Chênh lệch')}</span>
      </div>
      {props.panel.points.map((p, i) => {
        const diff = Number((p.value - p.baseline!).toFixed(5))
        return (
          <button key={i} onClick={() => props.select(p)}>
            <span>{p.label}</span>
            <span>{value(props, p.baseline!)}</span>
            <span>{value(props, p.value)}</span>
            <b>
              {diff > 0 ? '+' : ''}
              {value(props, diff)}
            </b>
          </button>
        )
      })}
    </div>
  )
}
export function PointDetails({ p, def }: { p: Point; def: Definition }) {
  const fields = [
    [t('Item', 'Đối tượng'), p.label],
    [t('Details', 'Chi tiết'), p.detail],
    [t('Destination', 'Điểm đến'), p.target],
    [t('Value', 'Giá trị'), fmt(p.value, def.config.unit)],
    [t('Reference', 'Đối chiếu'), p.baseline === undefined ? '' : fmt(p.baseline, def.config.unit)],
    [t('Status', 'Trạng thái'), p.status ? status(p) : ''],
  ]
  return (
    <dl className="weDetails">
      {fields.map(([k, v]) =>
        v ? (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
function RecordWidget({ panel, def, select }: Props) {
  return (
    <>
      <PointDetails def={def} p={panel.points[0]} />
      <button className="weRecord" onClick={() => select(panel.points[0])}>
        <span>{t('View details', 'Xem chi tiết')}</span> <ChevronRight size={16} />
      </button>
    </>
  )
}
function MultiRecordWidget({ panel, def, select }: Props) {
  const [filter, set] = useState('')
  const rows = useMemo(
    () =>
      panel.points.filter((p) =>
        keywords([p.label, p.detail, p.status ? status(p) : '', p.value].join(' ')).includes(
          keywords(filter),
        ),
      ),
    [panel.points, filter],
  )
  const columns: ColumnDef<Point>[] = [
    { accessorKey: 'label', header: t('Record', 'Bản ghi') },
    { accessorKey: 'value', header: t('Value', 'Giá trị') },
    { accessorKey: 'status', header: t('Status', 'Trạng thái') },
  ]
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })
  return (
    <div className="weTable">
      <label>
        <Search size={14} />
        <input
          aria-label={t('Filter records', 'Lọc bản ghi')}
          placeholder={t('Filter records', 'Lọc bản ghi')}
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <table>
        <thead>
          <tr>
            {table.getHeaderGroups()[0].headers.map((h) => (
              <th
                key={h.id}
                aria-sort={
                  h.column.getIsSorted() === 'asc'
                    ? 'ascending'
                    : h.column.getIsSorted() === 'desc'
                      ? 'descending'
                      : 'none'
                }
              >
                <button onClick={h.column.getToggleSortingHandler()}>
                  <span>{String(h.column.columnDef.header)}</span> <ArrowUpDown size={12} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => {
            const p = r.original
            return (
              <tr key={r.id} onClick={() => select(p)}>
                <td>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      select(p)
                    }}
                  >
                    {p.label}
                  </button>
                  {p.detail && <small>{p.detail}</small>}
                </td>
                <td>{fmt(p.value, def.config.unit)}</td>
                <td>{p.status && <span data-severity={p.status}>{status(p)}</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!rows.length && <p>{t('No results', 'Không có kết quả')}</p>}
    </div>
  )
}
const components: Record<Panel['patternId'], ComponentType<Props>> = {
  chartWidget: ChartWidget,
  cardWidget: CardWidget,
  messageListWidget: MessageListWidget,
  changeListWidget: ChangeListWidget,
  multiRecordWidget: MultiRecordWidget,
  recordWidget: RecordWidget,
  sankeyWidget: SankeyWidget,
}
export function Renderer({
  panel,
  select,
  trend,
  comparison,
}: {
  panel: Panel
  select: (p: Point) => void
  trend?: boolean
  comparison?: string
}) {
  const def = entry(panel.widgetId).definition
  const Component = trend ? ChartWidget : components[panel.patternId]
  if (!panel.points.length)
    return (
      <p className="weEmpty">
        {['stale', 'missing', 'invalid'].includes(panel.source)
          ? sourceLabel(panel.source)
          : t('No items at this time', 'Hiện không có mục nào')}
      </p>
    )
  return <Component panel={panel} select={select} def={def} comparison={comparison} />
}
