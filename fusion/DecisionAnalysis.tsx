import { useState } from 'react'
import { z } from 'zod'
import Markdown from 'react-markdown'
import { motion } from 'motion/react'
import { ArrowRight, Search, TrendingUp } from 'lucide-react'
import { type Business, t } from './business'
import { localName, topicFor } from './areaData'
import { center, local, num, failure } from './decisionData'

const modes = [
  ['forecast', 'Forecast|Dự báo'],
  ['classify', 'Classification|Phân loại'],
  ['regression', 'Regression|Hồi quy'],
  ['cluster', 'Clustering|Phân nhóm'],
  ['anomaly', 'Anomaly detection|Tìm bất thường'],
  ['optimize', 'Optimization|Tối ưu'],
  ['search', 'Vector search|Tìm theo nội dung'],
  ['assistant', 'Ask Oracle'],
]
const result = z.object({
  method: z.string(),
  text: z.string(),
  points: z.array(z.tuple([z.string(), z.number()])),
  topicId: z.string().optional(),
})
const parse = (s: string) =>
  s
    .trim()
    .split(/[,;\s]+/)
    .map(Number)
const examples = {
  erp: [
    'Cash flow|Dòng tiền',
    '126 138 151 170 161 358 194 210',
    'Accounts payable|Đối chiếu hóa đơn phải trả',
  ],
  scm: ['Demand|Nhu cầu hàng', '32 47 43 75 87 240 95 116', 'Stock replenishment|Bổ sung hàng hóa'],
  talent: [
    'Staffing needs|Nhu cầu nhân sự',
    '28 30 33 32 42 81 46 45',
    'Shift scheduling|Lập lịch ca làm việc',
  ],
  cx: ['Revenue|Doanh thu', '112 138 146 125 390 166 179 193', 'Renewal management|Quản lý gia hạn'],
}
function Trend({ values, next }: { values: number[]; next: number }) {
  const all = [...values, next],
    lo = Math.min(...all),
    hi = Math.max(...all)
  const y = (n: number) => 120 - (110 * (n - lo)) / (hi - lo || 1)
  const x = (i: number) => (i * 540) / values.length
  return (
    <svg
      viewBox="0 0 540 132"
      role="img"
      aria-label={t('Forecast', 'Dự báo') + ' · ' + num(next)}
      className="dcTrend"
    >
      {[10, 65, 120].map((v) => (
        <line key={v} x1="0" x2="540" y1={v} y2={v} stroke="#47626c" />
      ))}
      <motion.path
        d={values.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')}
        fill="none"
        stroke="#83d7ce"
        strokeWidth={2.5}
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.38 }}
      />
      <line
        x1={x(values.length - 1)}
        x2={540}
        y1={y(values[values.length - 1])}
        y2={y(next)}
        stroke="#f3c785"
        strokeWidth={2.5}
        strokeDasharray="5 5"
      />
      {all.map((v, i) => (
        <circle
          key={i}
          cx={x(i)}
          cy={y(v)}
          r={i === values.length ? 5 : 3}
          style={i === values.length ? { fill: '#f3c785' } : undefined}
        >
          <title>
            {i + 1} · {num(v)}
          </title>
        </circle>
      ))}
    </svg>
  )
}
export function DecisionAnalysis({ b, choose }: { b: Business; choose: (topic: string) => void }) {
  const [mode, setMode] = useState('forecast')
  const preset = examples[b.domain]
  const [series, setSeries] = useState(preset[1])
  const [x, setX] = useState('1 2 3 4 5 6 7 8')
  const [cap, budget] = useState(12)
  const [question, type] = useState(local(preset[2]))
  const [output, show] = useState<z.infer<typeof result>>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const query = ['search', 'assistant', 'classify'].includes(mode)
  const pair = mode === 'regression' || mode === 'optimize'
  const reset = () => {
    warn('')
    show(undefined)
  }
  async function analyze() {
    reset()
    wait(true)
    try {
      const ys = parse(series),
        xs = parse(x)
      if (
        !query &&
        (ys.length < 4 ||
          ys.length > 60 ||
          ys.some((v) => !Number.isFinite(v)) ||
          (pair && (ys.length !== xs.length || xs.some((v) => !Number.isFinite(v)))))
      )
        throw Error('422')
      show(
        result.parse(
          await center(
            b,
            query
              ? { operation: 'analyze', mode, query: question }
              : { operation: 'analyze', mode, series: ys, ...(pair ? { x: xs, budget: cap } : {}) },
          ),
        ),
      )
    } catch (e) {
      warn(failure(e))
    } finally {
      wait(false)
    }
  }
  const max = Math.max(...(output?.points.map((v) => Math.abs(v[1])) ?? []), 1)
  const topic = topicFor(output?.topicId)
  return (
    <div className="dcAnalysis">
      <div className="dcModes">
        {modes.map(([id, name]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            disabled={busy}
            onClick={() => {
              reset()
              setMode(id)
            }}
          >
            {local(name)}
          </button>
        ))}
      </div>
      <div className="dcContent">
        <h2>{local(modes.find((m) => m[0] === mode)![1])}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void analyze()
          }}
          onChange={reset}
        >
          <fieldset disabled={busy}>
            {query ? (
              <label>
                {t('Search this workflow catalog', 'Tra cứu danh mục quy trình')}
                <input
                  value={question}
                  onChange={(e) => type(e.target.value)}
                  maxLength={400}
                  required
                />
              </label>
            ) : (
              <>
                <p className="dcMuted">
                  {t(
                    'Scenario only. Enter 4–60 values, separated by spaces.',
                    'Kịch bản thử. Nhập 4–60 số, cách nhau bằng khoảng trắng.',
                  )}
                </p>
                <label>
                  {mode === 'optimize'
                    ? t('Benefit of each option', 'Lợi ích từng phương án')
                    : local(preset[0]) + ' (Y)'}
                  <input value={series} required onChange={(e) => setSeries(e.target.value)} />
                </label>
                {pair && (
                  <label>
                    {mode === 'optimize'
                      ? t('Cost of each option', 'Chi phí từng phương án')
                      : t('Driver (X)', 'Biến giải thích (X)')}
                    <input value={x} required onChange={(e) => setX(e.target.value)} />
                  </label>
                )}
                {mode === 'optimize' && (
                  <label>
                    {t('Budget', 'Ngân sách')}
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      required
                      value={cap}
                      onChange={(e) => budget(+e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            <button className="dcPrimary" type="submit">
              {query ? <Search /> : <TrendingUp />}
              {busy
                ? t('Analyzing…', 'Đang phân tích…')
                : query
                  ? t('Search', 'Tra cứu')
                  : t('Run analysis', 'Phân tích')}
            </button>
          </fieldset>
        </form>
        {error && <p role="alert">{error}</p>}
        {output && (
          <motion.div className="dcOutput" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <small>{output.method}</small>
            <Markdown allowedElements={['p', 'strong', 'em', 'ul', 'li', 'ol']} unwrapDisallowed>
              {output.text}
            </Markdown>
            {mode === 'forecast' && output.points.length > 0 && (
              <Trend values={parse(series)} next={output.points[0][1]} />
            )}
            {output.points.map(([key, value], i) => (
              <div className="dcPlot" key={key + i}>
                <span>{key}</span>
                <b>{num(value)}</b>
                <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.abs(value) / max }} />
              </div>
            ))}
            {topic && (
              <button onClick={() => choose(topic.id)}>
                {localName(topic.title)} <ArrowRight />
              </button>
            )}
          </motion.div>
        )}
      </div>
    </div>
  )
}
