import { DecisionCenter } from './DecisionCenter'
import { useState } from 'react'
import { Bell, ChevronDown, ChevronRight, GitMerge, Mail, MessageCircle, X } from 'lucide-react'
import type { Context } from './BusinessWorkspace'
import { type PriorityQueue, type RecordItem, label, offline, t, useSaved } from './business'
import { areas, keywords, localName, topicFor } from './areaData'
import { tr } from './locale'
import { canReadLayer } from './systemLink'
import { useStudio } from './store'

type Level = PriorityQueue['items'][number]['level']
const levelName = (v: Level) =>
  ({
    now: t('Immediate', 'Khẩn cấp'),
    next: t('Next', 'Tiếp theo'),
    watch: t('Monitor', 'Theo dõi'),
  })[v]

type Props = Context & {
  ask: (q: string, topic: string) => boolean | undefined
  compose: (record: RecordItem) => void
}

export function PriorityActions({ b, open, review, ask, compose }: Props) {
  const [local, save] = useSaved<string[]>(b.key + '.reminders', [])
  const [filter, search] = useState('')
  const [source, launch] = useState<string>()
  const [limit, expand] = useState(5)
  const [level, focus] = useState<Level | 'all'>('all')
  const [waiting, notify] = useState('')
  const role = useStudio((s) => s.role)
  const dismiss = offline() ? local : b.dismissed
  const queue = b.priority
  const rule = queue?.rule
  const locked = !offline() && (b.busy || b.loading || !!b.error || !b.allowed)
  const layer = areas(b.domain).find((a) => a.id === topicFor(rule?.topicId)?.layerId)
  if (!queue || !rule) return <p>{tr('Loading')}</p>
  if (!layer || !canReadLayer(b.app, layer, role)) return <p>{tr('Access restricted')}</p>
  const tasks = queue.items.flatMap((item) => {
    const r = b.records.find((v) => v.id === item.recordId)
    const key = 'review:' + item.recordId
    if (!r || dismiss.includes(key)) return []
    return [{ r, item, key }]
  })
  const matches = tasks.filter(
    ({ r, item }) =>
      (level === 'all' || level === item.level) &&
      keywords([label(r), r.id, r.name, item.recipient.join(' ')].join(' ')).includes(keywords(filter)),
  )
  function change(key?: string) {
    if (!key) {
      search('')
      expand(5)
      focus('all')
    }
    if (offline()) save(key ? [...dismiss, key] : [])
    else void b.changeReminder(key)
  }
  return (
    <>
      <div className="bizRow">
        <h3>
          {tr('Priority Actions')} ({tasks.length})
        </h3>
        <button
          aria-label={t('Reset reminders', 'Hiện lại nhắc việc')}
          title={t('Reset reminders', 'Hiện lại nhắc việc')}
          disabled={locked || (!dismiss.length && !filter && level === 'all')}
          onClick={() => change()}
        >
          <Bell />
        </button>
      </div>
      <DecisionCenter b={b} source={source} clearSource={() => launch(undefined)} />
      <div className="priorityFilter">
        {(['all', 'now', 'next', 'watch'] as const).map((l) => {
          const n = l === 'all' ? tasks.length : tasks.filter((v) => v.item.level === l).length
          return n || l === level ? (
            <button
              key={l}
              aria-pressed={level === l}
              onClick={() => {
                focus(l)
                expand(5)
              }}
            >
              {l === 'all' ? t('All', 'Tất cả') : levelName(l)}
              {l !== 'all' && ' ' + n}
            </button>
          ) : null
        })}
      </div>
      <div className="tasksList" key={level}>
        {b.run && !b.notice && (
          <button className="bizSolid" onClick={() => b.show(true)}>
            {t('Last decision', 'Quyết định gần nhất')} · {b.run.record.id}
          </button>
        )}
        {b.records.length > 4 && (
          <input
            type="search"
            aria-label={tr('Search')}
            placeholder={tr('Search')}
            value={filter}
            onChange={(e) => {
              search(e.target.value)
              expand(5)
            }}
          />
        )}
        {!!tasks.length && !matches.length && <p role="status">{tr('No matching actions')}</p>}
        {matches.slice(0, limit).map(({ r, item, key }) => {
          const title = b.domain === 'scm' ? r.id : label(r)
          const question = t('Why is this a priority? ', 'Vì sao cần ưu tiên? ') + title
          return (
            <article
              className="bizTask priorityTask"
              key={key}
              data-level={item.level}
              data-record={r.id}
            >
              <div className="bizRow">
                <small>
                  <span className="priorityFlag">{levelName(item.level)}</span>
                </small>
                <button
                  aria-label={tr('Dismiss') + ' ' + title}
                  disabled={locked}
                  onClick={() => change(key)}
                >
                  <X />
                </button>
              </div>
              <strong>{title}</strong>
              <p>{localName(item.facts)}</p>
              <details name="decision-brief">
                <summary>
                  {t('Why this matters', 'Vì sao cần xử lý')} <ChevronDown />
                </summary>
                <dl>
                  <dt>{t('Domain', 'Phạm vi')}</dt>
                  <dd>{localName(rule.domain)}</dd>
                  <dt>{t('Context', 'Dữ liệu cần xem')}</dt>
                  <dd>{localName(rule.context)}</dd>
                  <dt>{t('Priority rule', 'Quy tắc ưu tiên')}</dt>
                  <dd>{localName(rule.reason)}</dd>
                  <dt>
                    <GitMerge size={14} />
                    {t('Cross-agent insight', 'Đối chiếu giữa tác tử')}
                  </dt>
                  <dd>
                    {localName(item.link)}
                    <small>{rule.agents.join(' · ')}</small>
                  </dd>
                  <dt>{t('Choices', 'Lựa chọn xử lý')}</dt>
                  <dd>{localName(rule.action)}</dd>
                </dl>
                {!offline() && b.app.askEnabled !== false && (
                  <button
                    className="briefAsk"
                    onClick={() => {
                      notify(ask(question, rule.topicId) ? '' : key)
                    }}
                  >
                    <MessageCircle size={15} /> Ask Oracle
                  </button>
                )}
                <button className="priorityFlow" disabled={locked} onClick={() => launch(r.id)}>
                  {t('Open workflow', 'Mở quy trình')} <ChevronRight size={15} />
                </button>
                {waiting === key && (
                  <small>{t('Wait for the current reply.', 'Hãy đợi phản hồi hiện tại.')}</small>
                )}
              </details>
              <button className="priorityMail" onClick={() => compose(r)}>
                <Mail size={15} />
                <span>
                  {t('Draft for', 'Soạn thư cho')} {localName(item.recipient)}
                </span>
                <ChevronRight size={14} />
              </button>
              {!offline() && b.canStart && (
                <button className="bizSolid" disabled={locked} onClick={() => review(r)}>
                  {b.pending
                    ? t('View pending action', 'Xem việc đang chờ')
                    : r.step
                      ? t(r.step, r.task!)
                      : b.domain === 'scm'
                        ? t('Review replenishment', 'Xem đề xuất bổ sung')
                        : b.domain === 'cx'
                          ? t('Review follow-up', 'Xem đề xuất theo dõi')
                          : t('Review assessment', 'Xem xét đánh giá')}
                </button>
              )}
            </article>
          )
        })}
        {matches.length > limit && (
          <button className="bizSolid" onClick={() => expand(limit + 5)}>
            {tr('Show more')} ({matches.length - limit})
          </button>
        )}
        {!tasks.length &&
          (!dismiss.length ? (
            <p>{t('No pending actions', 'Không có việc chờ xử lý')}</p>
          ) : (
            <button disabled={locked} onClick={() => change()}>
              {t('Restore reminders', 'Hiện lại nhắc việc')}
            </button>
          ))}
      </div>
      <div className="bizComms">
        <h3>{tr('Communications')}</h3>
        <button aria-label={tr('Communications')} onClick={() => open('draft')}>
          <Mail />
          <span>
            {tr(b.app.comms[0]?.title || localName(rule.domain))}
            <small>{t('Summary and next steps', 'Tóm tắt và việc cần làm')}</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </>
  )
}
