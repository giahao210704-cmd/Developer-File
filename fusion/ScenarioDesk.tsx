import { useState } from 'react'
import { ArrowRight, Check, ChartSpline } from 'lucide-react'
import { type Business, t } from './business'
import { areas, type Topic, localName, topicFor } from './areaData'
import { canReadLayer } from './systemLink'
import { useStudio } from './store'

type Props = { b: Business; choose: (topic: Topic, question?: string) => void }
export function ScenarioDesk({ b, choose }: Props) {
  const role = useStudio((s) => s.role)
  const models = (b.models ?? []).filter((m) => {
    const layer = areas(b.domain).find((a) => a.id === topicFor(m.topicId)?.layerId)
    return layer && canReadLayer(b.app, layer, role)
  })
  const [active, pick] = useState('')
  const [input, change] = useState<string>()
  const model = models.find((m) => m.name === active) ?? models[0]
  if (!model) return <p>{t('No permitted data sources', 'Không có nguồn dữ liệu được phép')}</p>
  const topic = topicFor(model.topicId)!
  const value = input ?? model.example
  const caption = (example: string, name: string) =>
    !example
      ? t('Integration required', 'Cần tích hợp')
      : name === 'LLM + RAG'
        ? t('Catalog search', 'Tra cứu danh mục')
        : example === 'pipeline'
          ? t('Workspace data', 'Dữ liệu workspace')
          : t('Scenario', 'Kịch bản')
  return (
    <div className="expertBody">
      <div className="expertList liveList">
        {models.map((m) => (
          <button
            key={m.name}
            aria-pressed={m.name === model.name}
            onClick={() => {
              pick(m.name)
              change(undefined)
            }}
          >
            <span>
              {m.name}
              <small>{caption(m.example, m.name)}</small>
            </span>
            {m.name === model.name && <Check size={15} />}
          </button>
        ))}
      </div>
      <div className="expertDetail liveDetail" key={model.name}>
        <div>
          <ChartSpline size={17} />
          {localName(topic.title)}
        </div>
        <h3>{model.name}</h3>
        <p>{localName(model.prompt)}</p>
        {model.example ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (value.trim()) choose(topic, model.name + ': ' + value.trim())
            }}
          >
            <label>
              {model.example === 'pipeline'
                ? t('Current opportunity values', 'Giá trị cơ hội hiện tại')
                : t('Example input · editable', 'Dữ liệu minh họa · có thể sửa')}
              <input
                value={value}
                required
                maxLength={600}
                readOnly={model.example === 'pipeline'}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <button
              className="btn primary"
              disabled={!value.trim() || b.app.askEnabled === false || b.busy}
            >
              Ask Oracle <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <small>
            {t(
              'A validated model and an approved data source are required.',
              'Cần mô hình đã kiểm định và nguồn dữ liệu đã được cấp quyền.',
            )}
          </small>
        )}
      </div>
    </div>
  )
}
