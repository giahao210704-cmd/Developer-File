import { useState } from 'react'
import { locale } from './locale'
import { motion } from 'motion/react'
import {
  ArrowRight,
  GitBranch,
  Check,
  Search,
  ChevronRight,
  Inbox,
  Table2,
  ChartNoAxesCombined,
  ChevronLeft,
  Plus,
} from 'lucide-react'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
} from '@tanstack/react-table'
import { Window } from './ui'
import { areas, blocks, keywords, localName, topicFor } from './areaData'
import { type Business, t, offline } from './business'
import { pillar, canReadLayer } from './systemLink'
import { useStudio } from './store'
import { type Book, type Decision, num, useBook, statusName } from './decisionData'
import { DecisionAnalysis } from './DecisionAnalysis'
import { DecisionFlow } from './DecisionFlow'

type Entry = Book['objects'][number]
function Records({ book }: { book: Book }) {
  const [query, search] = useState('')
  const [key, inspect] = useState('')
  const data = book.objects.filter((o) =>
    keywords([o.title, o.kind, o.id, o.source].join(' ')).includes(keywords(query)),
  )
  const columns: ColumnDef<Entry>[] = [
    { header: t('Record', 'Bản ghi'), accessorKey: 'kind' },
    { header: t('Subject', 'Đối tượng'), accessorKey: 'title' },
    {
      header: t('Origin', 'Nguồn'),
      accessorKey: 'source',
      cell: ({ row }) => (row.original.source === 'talent' ? 'HCM' : row.original.source.toUpperCase()),
    },
    {
      header: t('Date', 'Ngày'),
      accessorKey: 'time',
      cell: ({ row }) => new Date(row.original.time).toLocaleDateString(locale()),
    },
  ]
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })
  const row = data.find((item) => item.id === key) ?? data[0]
  return (
    <div className="dcRecords">
      <label className="dcFilter">
        <Search />
        <input
          type="search"
          placeholder={t('Find a record', 'Tìm bản ghi')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {row ? (
        <>
          <div className="dcTable">
            <table>
              <thead>
                {table.getHeaderGroups().map((g) => (
                  <tr key={g.id}>
                    {g.headers.map((h) => (
                      <th key={h.id}>
                        <button onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}{' '}
                          {h.column.getIsSorted() === 'asc'
                            ? '↑'
                            : h.column.getIsSorted() === 'desc'
                              ? '↓'
                              : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((r) => (
                  <tr
                    key={r.original.id}
                    tabIndex={0}
                    aria-selected={row === r.original}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') inspect(r.original.id)
                    }}
                    onClick={() => inspect(r.original.id)}
                  >
                    {r.getVisibleCells().map((c) => (
                      <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dcFacts">
            <b>{row.id}</b>
            <span>Run · {row.runId}</span>
            {Object.entries(row.data).map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{typeof v === 'number' ? num(v) : String(v)}</b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p>
          {query
            ? t('No matches', 'Không có kết quả')
            : t('Approved records will appear here.', 'Bản ghi sẽ xuất hiện sau khi duyệt phiếu.')}
        </p>
      )}
    </div>
  )
}

function Panel({
  b,
  book,
  initial,
  refresh,
}: {
  b: Business
  book: Book
  initial?: string
  refresh: () => void
}) {
  const role = useStudio((s) => s.role)
  const permitted = (topic: string) => {
    const a = areas(b.domain).find((v) => v.id === topicFor(topic)?.layerId)
    return a && canReadLayer(b.app, a, role)
  }
  const groups = blocks(b.domain)
    .map((g) => ({ ...g, topics: g.topics.filter((k) => permitted(k.id)) }))
    .filter((g) => g.topics.length)
  const inbox = book.cases.filter((c) => permitted(c.topicId))
  const [tab, switchTo] = useState(initial === 'inbox' ? 'inbox' : 'flow')
  const [key, select] = useState(
    initial ??
      {
        cx: 'cx.leads',
        scm: 'scm.stock-replenishment',
        talent: 'talent.talent',
        erp: 'erp.period-close',
      }[b.domain],
  )
  const [selected, read] = useState<Decision>()
  const [query, search] = useState('')
  const [filter, only] = useState('')
  const active =
    selected && permitted(selected.topicId)
      ? (inbox.find((c) => c.runId === selected.runId && c.revision >= selected.revision) ?? selected)
      : undefined
  const group =
    groups.find((g) => g.topics.some((topic) => topic.id === (active?.topicId ?? key))) ?? groups[0]
  const rule = book.rules.find((rule) => rule.block === group?.id)
  const topic = group?.topics.find((item) => item.id === (active?.topicId ?? key)) ?? group?.topics[0]
  if (!group || !topic || !rule)
    return <p role="alert">{t('Access restricted', 'Không có quyền truy cập')}</p>
  const choose = (k: string) => {
    read(undefined)
    select(k)
    search('')
    switchTo('flow')
  }
  const matched = groups.flatMap((g) =>
    g.topics.filter((v) =>
      keywords([...v.title, ...g.title, v.specialist].join(' ')).includes(keywords(query)),
    ),
  )
  const pending = inbox.filter((v) => v.phase === 'waiting' || v.phase === 'approved')
  const tabs = [
    { id: 'flow', name: t('Workflow', 'Quy trình'), Icon: GitBranch },
    { id: 'inbox', name: t('Reviews', 'Phiếu duyệt'), Icon: Inbox },
    { id: 'records', name: t('Records', 'Bản ghi'), Icon: Table2 },
    { id: 'analysis', name: t('Analysis', 'Phân tích'), Icon: ChartNoAxesCombined },
  ]
  const rows = inbox
    .filter((c) => !filter || c.phase === filter)
    .sort(
      (a, b) =>
        Number(b.phase === 'waiting') - Number(a.phase === 'waiting') ||
        ['now', 'next', 'watch'].indexOf(a.level) - ['now', 'next', 'watch'].indexOf(b.level),
    )
  return (
    <div className="dc">
      <div className="dcNavigation">
        {tabs
          .filter((tab) => !offline() || tab.id === 'flow')
          .map(({ id, name, Icon }) => (
            <button
              key={id}
              onClick={() => {
                read(undefined)
                switchTo(id)
              }}
              aria-pressed={tab === id}
            >
              <Icon />
              {name}
              {id === 'inbox' && pending.length > 0 && <small>{pending.length}</small>}
            </button>
          ))}
        <span>
          {offline()
            ? t('Offline simulation', 'Mô phỏng ngoại tuyến')
            : t('DEV workspace', 'Không gian DEV')}
        </span>
      </div>
      <motion.div
        key={tab + (active?.runId ?? '')}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="dcBody"
      >
        {tab === 'analysis' ? (
          <DecisionAnalysis b={b} choose={choose} />
        ) : tab === 'records' ? (
          <Records
            book={{
              ...book,
              objects: book.objects.filter(
                (o) => o.source !== b.domain || inbox.some((c) => c.runId === o.runId),
              ),
            }}
          />
        ) : tab === 'inbox' && !active ? (
          <div className="dcInbox">
            <div className="dcBetween">
              <select
                value={filter}
                aria-label={t('Status', 'Trạng thái')}
                onChange={(e) => only(e.target.value)}
              >
                <option value="">{t('All statuses', 'Mọi trạng thái')}</option>
                {['waiting', 'approved', 'completed', 'signed', 'rejected'].map((s) => (
                  <option value={s} key={s}>
                    {statusName(s)}
                  </option>
                ))}
              </select>
              <button onClick={() => choose(key)}>
                <Plus />
                {t('New request', 'Tạo phiếu')}
              </button>
            </div>
            {inbox.length > 0 && (
              <div className="dcCounts">
                {[
                  'waiting',
                  ...(b.domain === 'cx' ? ['approved', 'signed'] : ['completed']),
                  'rejected',
                ].map((status) => (
                  <button
                    key={status}
                    aria-pressed={filter === status}
                    onClick={() => only(filter === status ? '' : status)}
                  >
                    <motion.b
                      key={inbox.filter((v) => v.phase === status).length}
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1 }}
                    >
                      {inbox.filter((v) => v.phase === status).length}
                    </motion.b>
                    <span>{statusName(status)}</span>
                  </button>
                ))}
              </div>
            )}
            {rows.length ? (
              rows.map((c) => (
                <button className="dcCase" key={c.runId} onClick={() => read(c)}>
                  <small data-level={c.level}>{statusName(c.level)}</small>
                  <span>
                    <strong>{c.subject}</strong>
                    <small>
                      {localName(topicFor(c.topicId)!.title)} ·{' '}
                      {new Date(c.time!).toLocaleString(locale())}
                    </small>
                  </span>
                  <b>{statusName(c.phase)}</b>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <p>
                {t(
                  'No matching requests. Select a workflow to begin.',
                  'Chưa có phiếu phù hợp. Chọn quy trình để tạo phiếu.',
                )}
              </p>
            )}
          </div>
        ) : (
          <div className={'dcCanvas' + (active ? ' dcSingle' : '')}>
            {!active && (
              <div className="dcList">
                <label className="dcFilter">
                  <Search />
                  <input
                    type="search"
                    placeholder={t('Find an agent or topic', 'Tìm tác tử, nghiệp vụ')}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {query ? (
                  matched.length ? (
                    matched.map((k) => (
                      <button key={k.id} onClick={() => choose(k.id)}>
                        {localName(k.title)}
                      </button>
                    ))
                  ) : (
                    <p>{t('No results', 'Không có kết quả')}</p>
                  )
                ) : (
                  groups.map((g, i) => (
                    <button
                      key={g.id}
                      aria-pressed={group.id === g.id}
                      onClick={() => choose(g.topics[0].id)}
                    >
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      {localName(g.title)}
                      {group.id === g.id && <Check />}
                    </button>
                  ))
                )}
              </div>
            )}
            <div className="dcDetail">
              {active ? (
                <button
                  className="dcBack"
                  onClick={() => {
                    read(undefined)
                    refresh()
                    switchTo('inbox')
                  }}
                >
                  <ChevronLeft />
                  {t('Reviews', 'Phiếu duyệt')}
                </button>
              ) : (
                <div className="dcSelect">
                  <label>
                    {t('Business block', 'Khối nghiệp vụ')}
                    <select
                      value={group.id}
                      onChange={(e) => choose(groups.find((g) => g.id === e.target.value)!.topics[0].id)}
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {localName(g.title)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('Function', 'Nghiệp vụ')}
                    <select
                      className="dcTopic"
                      value={topic.id}
                      onChange={(e) => choose(e.target.value)}
                    >
                      {group.topics.map((v) => (
                        <option key={v.id} value={v.id}>
                          {localName(v.title)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>{topic.specialist}</small>
                </div>
              )}
              <DecisionFlow
                key={active?.runId ?? topic.id}
                b={b}
                rule={rule}
                topicId={topic.id}
                book={book}
                active={active}
                onSave={(v) => {
                  read(v)
                  switchTo('inbox')
                  refresh()
                }}
              />
            </div>
          </div>
        )}
      </motion.div>
    </div>
  )
}

export function DecisionCenter({
  b,
  topicId,
  source,
  clearSource,
}: {
  b: Business
  topicId?: string
  source?: string
  clearSource?: () => void
}) {
  const selected = b.records.find((r) => r.id === source)
  const [opened, show] = useState('')
  const q = useBook(b, !!opened || !!selected, !topicId)
  const pending = q.data?.cases.filter((c) => ['waiting', 'approved'].includes(c.phase)).length ?? 0
  return (
    <>
      <button
        type="button"
        disabled={!offline() && (b.retrying || !!b.error || b.loading)}
        className="dcLaunch"
        onClick={() => show(topicId ?? (pending ? 'inbox' : 'flow'))}
      >
        <GitBranch size={16} />
        <span>
          {topicId ? t('Open workflow', 'Mở quy trình') : t('Action center', 'Trung tâm hành động')}
        </span>
        {pending > 0 && <b>{pending}</b>}
        <ArrowRight size={15} />
      </button>
      {(opened || selected) && (
        <Window
          wide
          close={() => {
            show('')
            clearSource?.()
          }}
          title={pillar[b.domain] + ' · ' + t('Action center', 'Trung tâm hành động')}
        >
          {q.isError ? (
            <button onClick={() => void q.refetch()}>
              {t('Could not read the workspace. Retry', 'Không đọc được dữ liệu. Thử lại')}
            </button>
          ) : !q.data ? (
            <p role="status">{t('Loading…', 'Đang tải…')}</p>
          ) : (
            <Panel
              key={b.key + b.scopeKey}
              b={selected ? { ...b, selected } : b}
              initial={
                selected
                  ? b.priority?.rule.topicId
                  : (topicId ?? (opened === 'inbox' ? opened : undefined))
              }
              book={q.data}
              refresh={() => void q.refetch()}
            />
          )}
        </Window>
      )}
    </>
  )
}
