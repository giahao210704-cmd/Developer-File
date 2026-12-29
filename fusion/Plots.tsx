import { businessValue, ownsBinding } from './systemLink'
import { label } from './business'
import { tr, locale, useLanguage } from './locale'
import { useEffect, useRef } from 'react'
import { init, use as registerCharts, type EChartsCoreOption } from 'echarts/core'
import { LineChart, BarChart, PieChart, HeatmapChart, SankeyChart } from 'echarts/charts'
import { TooltipComponent, GridComponent, VisualMapComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { timing, useQuietMotion } from './motion'
import type { Widget } from './schema'
import { records, metric, round, type Snapshot } from './retail'
registerCharts([
  LineChart,
  BarChart,
  PieChart,
  HeatmapChart,
  SankeyChart,
  TooltipComponent,
  GridComponent,
  VisualMapComponent,
  SVGRenderer,
])
const teal = '#27d2bf',
  blue = '#70b3fe',
  slate = '#3a6175',
  gold = '#f5b84b',
  lilac = '#b6a5f9'

export function Plot({ widget: w, data: d }: { widget: Widget; data: Snapshot }) {
  const ref = useRef<HTMLDivElement>(null)
  const instance = useRef<ReturnType<typeof init> | null>(null)
  const reduce = useQuietMotion()
  const language = useLanguage()
  useEffect(() => {
    const el = ref.current!
    const chart = init(el, undefined, { renderer: 'svg' })
    instance.current = chart
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (
          el.clientWidth &&
          el.clientHeight &&
          (el.clientWidth !== chart.getWidth() || el.clientHeight !== chart.getHeight())
        )
          chart.resize()
      })
    })
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [w.kind])
  useEffect(() => {
    const chart = instance.current!
    const opt = options(w, d)
    chart.setOption({
      ...opt,
      animation: !reduce,
      animationDuration: timing.chart * 1000,
      animationDurationUpdate: timing.reflow * 1000,
      animationEasingUpdate: 'cubicOut',
      animationEasing: 'cubicOut',
      textStyle: { fontFamily: 'Inter Variable, Arial, sans-serif', fontSize: 12, color: '#bacfd7' },
      tooltip: {
        trigger:
          w.kind === 'Donut Chart' || w.kind === 'Heatmap' || w.kind === 'Sankey' ? 'item' : 'axis',
        backgroundColor: '#071820',
        textStyle: { fontSize: 12, color: '#f4f7f8' },
        borderColor: '#305660',
        confine: true,
        renderMode: 'richText',
      },
    })
  }, [w, d, reduce, language])
  return <div className="chart" role="img" aria-label={w.kind + ' for ' + w.title} ref={ref} />
}
function options(w: Widget, d: Snapshot): EChartsCoreOption {
  if (d.business && ownsBinding(d.business.domain, w.binding)) {
    const f = d.business
    const records = f.records.map((r) => ({
      name: f.domain === 'scm' ? r.id : label(r),
      value: businessValue(f.domain, r, f.buffer).value,
      itemStyle: { color: f.record.id === r.id ? '#db9652' : '#339f99' },
    }))
    const grid = { left: 12, right: 14, top: 16, bottom: 8, containLabel: true }
    if (w.kind === 'Donut Chart')
      return {
        series: [
          {
            type: 'pie',
            radius: ['45%', '75%'],
            label: { show: false },
            data: records.map(({ name, value }) => ({ name, value })),
          },
        ],
      }
    if (w.kind === 'Sankey')
      return {
        series: [
          {
            type: 'sankey',
            left: 12,
            right: '35%',
            top: 8,
            bottom: 8,
            label: { color: '#8aa8b0' },
            data: [{ name: f.source }, ...records.map((r) => ({ name: r.name }))],
            links: records.map((r) => ({ source: f.source, target: r.name, value: r.value })),
          },
        ],
      }
    const xAxis = {
      type: 'category' as const,
      data: records.map((r) => r.name),
      axisLabel: { color: '#8daab2', width: 88, overflow: 'truncate' as const, hideOverlap: true },
    }
    if (w.kind === 'Heatmap')
      return {
        grid,
        xAxis,
        yAxis: { type: 'category', data: [f.metric.unit] },
        visualMap: {
          show: false,
          min: 0,
          max: Math.max(...records.map((r) => r.value), 1),
          inRange: { color: ['#b8dadd', '#16706c'] },
        },
        series: [{ type: 'heatmap', data: records.map((r, i) => [i, 0, r.value]) }],
      }
    return {
      grid,
      xAxis,
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8daab2' },
        splitLine: { lineStyle: { color: '#96aeb842' } },
      },
      series: [
        w.kind === 'Bar Chart'
          ? { type: 'bar', barMaxWidth: 42, name: f.metric.unit, data: records }
          : {
              type: 'line',
              lineStyle: { color: teal, type: w.kind === 'Forecast Chart' ? 'dashed' : 'solid' },
              areaStyle: w.kind === 'Area Chart' ? { color: teal, opacity: 0.14 } : undefined,
              name: f.metric.unit,
              data: records,
            },
      ],
    }
  }
  const m = metric(d, w.binding),
    v = m.value
  const sales = w.binding === 'Sales',
    inventory = w.binding === 'Inventory'
  const split = [0.42, 0.32, 0.18, 0.08]
  if (w.kind === 'Sankey') {
    const rows = (d.rows ?? records).filter(
      (r) => d.source === 'Vietnam retail network' || d.source === r[1],
    )
    const cities = Array.from(new Set(rows.map((r) => r[1])))
    return {
      series: [
        {
          type: 'sankey',
          left: 5,
          right: 8,
          top: 8,
          bottom: 6,
          nodeWidth: 12,
          nodeGap: 9,
          data: [...cities, ...rows.map((r) => r[0])].map((name, i) => ({
            name,
            itemStyle: { color: [teal, blue, gold, lilac][i % 4] },
          })),
          links: rows.map((r) => ({ source: r[1], target: r[0], value: r[2] })),
          label: { position: 'inside', color: '#fff', fontSize: 11 },
          lineStyle: { color: 'gradient', opacity: 0.35 },
        },
      ],
    }
  }
  if (w.kind === 'Donut Chart') {
    const rate = m.unit === '%' ? v : Math.min(100, Math.round(v))
    return {
      series: [
        {
          type: 'pie',
          radius: ['72%', '93%'],
          center: ['50%', '50%'],
          label: { show: false },
          itemStyle: { borderRadius: 3, borderColor: '#122F40', borderWidth: 2 },
          data: [
            { value: rate, name: tr('Covered'), itemStyle: { color: teal } },
            {
              value: Math.round((100 - rate) * 0.625),
              name: tr('Training'),
              itemStyle: { color: blue },
            },
            {
              value: 100 - rate - Math.round((100 - rate) * 0.625),
              name: tr('Open'),
              itemStyle: { color: gold },
            },
          ],
        },
      ],
    }
  }
  const heat = w.kind === 'Heatmap',
    bars = w.kind === 'Bar Chart',
    forecast = w.kind === 'Forecast Chart'
  const xAxis = {
    type: 'category',
    boundaryGap: bars || heat,
    data:
      bars && sales
        ? ['Lead', 'Qualified', 'Proposal', 'Closing'].map((s) => tr(s))
        : Array.from({ length: 6 }, (_, i) =>
            new Intl.DateTimeFormat(locale(), { month: 'short' }).format(new Date(2026, i, 1)),
          ),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: '#b0cad3', fontSize: 11, interval: 0, hideOverlap: true },
  }
  const yAxis = {
    type: 'value',
    splitNumber: 3,
    axisLabel: {
      color: '#abc3cc',
      fontSize: 11,
      formatter: '{value}' + (m.unit === 'B VND' ? 'B' : m.unit === '%' ? '%' : ''),
    },
    splitLine: { lineStyle: { type: 'dashed', color: '#295060' } },
  }
  const grid = { left: 3, right: 14, bottom: 2, top: 12, containLabel: true }
  if (heat)
    return {
      grid,
      xAxis,
      yAxis: { type: 'category', data: ['HCM', 'HN', 'ĐN'] },
      visualMap: { show: false, min: 0, max: v, inRange: { color: ['#244852', '#1c9b92', '#f5b84b'] } },
      series: [
        {
          type: 'heatmap',
          itemStyle: { borderColor: '#122f40', borderWidth: 2 },
          data: Array.from({ length: 18 }, (_, i) => [
            i % 6,
            Math.floor(i / 6),
            round((v * ((i * 17 + 34) % 100)) / 100),
          ]),
        },
      ],
    }
  if (bars)
    return {
      xAxis,
      yAxis,
      grid,
      series: [
        {
          type: 'bar',
          name: m.unit,
          barWidth: '55%',
          itemStyle: { borderRadius: [4, 4, 0, 0] },
          data: (sales ? split : [0.66, 0.8, 0.73, 0.87, 0.96, 1]).map((n, i) => ({
            value: round(v * n),
            itemStyle: {
              color: (sales ? [blue, lilac, teal, gold] : [blue, teal])[i % (sales ? 4 : 2)],
            },
          })),
        },
      ],
    }
  const series = (values: (number | null)[], name: string, color: string, second = false) => ({
    type: 'line',
    name: tr(name),
    smooth: 0.35,
    showSymbol: false,
    symbol: 'circle',
    symbolSize: 7,
    lineStyle: { width: second ? 1.8 : 2.6, type: second ? 'dashed' : 'solid' },
    itemStyle: { color },
    areaStyle: !second && w.kind === 'Area Chart' ? { color, opacity: 0.1 } : undefined,
    data: values.map((n) => (n === null ? null : round(n * v))),
  })
  const main = inventory ? [0.46, 0.68, 0.62, 0.9, 0.74, 1] : [0.54, 0.69, 0.64, 0.82, 0.78, 1]
  const target = inventory ? [0.4, 0.4, 0.4, 0.4, 0.4, 0.4] : [0.47, 0.53, 0.62, 0.69, 0.8, 0.93]
  return {
    grid,
    xAxis,
    yAxis,
    series: forecast
      ? [
          series([...main.slice(0, 4), null, null], 'Actual', teal),
          series([null, null, null, 0.82, 0.95, 1.12], 'Forecast', gold, true),
        ]
      : [
          series(main, m.unit, inventory ? teal : blue),
          series(target, inventory ? 'Safety limit' : 'Plan', inventory ? gold : teal, true),
        ],
  }
}
export function Ring({ value }: { value: number }) {
  const training = Math.round((100 - value) * 0.625)
  return (
    <div className="ringLabel">
      <b>{value}%</b>
      <small>{tr('Ready')}</small>
      <span className="sr-only">
        {tr('Training')} {training}%
      </span>
    </div>
  )
}
export const legends = { slate, teal, blue, gold, lilac }
