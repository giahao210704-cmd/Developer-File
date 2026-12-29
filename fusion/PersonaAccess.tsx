import { useState } from 'react'
import { motion } from 'motion/react'
import { z } from 'zod'
import {
  BookOpenCheck,
  Check,
  Clock3,
  Download,
  FileText,
  Globe,
  Link,
  LockKeyhole,
  Router,
  Save,
  ShieldCheck,
  TableProperties,
  UserCog,
  UsersRound,
  X,
} from 'lucide-react'
import original from '../control/personas.json'
import { phrase, tr } from './locale'
import { domains, saveFile } from './schema'
import { matches, NoMatches } from './ModuleLayer'
import { pillar as teamName } from './systemLink'
import { notify, useStudio } from './store'

const resources = ['Business Object', 'Document', 'Deep Link', 'Channel'] as const
const permissions = ['Read', 'Update', 'Delete'] as const
const people = ['Employee', 'Manager', 'Administrator'] as const
const teams = ['Payables', 'ERP', 'SCM', 'HCM', 'CX'] as const
type Team = (typeof teams)[number]
const triggers = ['REST', 'Email', 'Schedule'] as const
const tabs = [
  ['Builder', UserCog],
  ['Run access', UsersRound],
  ['Service account', Clock3],
] as const
const symbols = [TableProperties, FileText, Link, Globe]
const schema = z.object({
  version: z.literal(1),
  team: z.enum(teams),
  builder: z.object({
    pillars: z.array(z.enum(domains)),
    resources: z.record(z.enum(resources), z.array(z.enum(permissions))),
    visibility: z.enum(['Own runs', 'All runs']),
  }),
  run: z.record(z.enum(people), z.boolean()),
  service: z.object({
    enabled: z.boolean(),
    subject: z.string().max(100),
    triggers: z.array(z.enum(triggers)),
    schedule: z.boolean(),
  }),
})
type Policy = z.infer<typeof schema>
function load(team: Team, storage: string) {
  try {
    const plan = schema.parse(JSON.parse(localStorage.getItem(storage) ?? ''))
    if (plan.team === team) return plan
  } catch {
    /* Unavailable or invalid local draft. */
  }
  return schema.parse(
    team === 'Payables'
      ? original
      : {
          ...original,
          team,
          builder: { ...original.builder, pillars: [team] },
          run: { Employee: false, Manager: false, Administrator: false },
        },
  )
}
function toggle<T>(list: T[], item: T) {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}
function Switch({ name, on, change }: { name: string; on: boolean; change: () => void }) {
  return (
    <button
      className="accessSwitch"
      type="button"
      role="switch"
      aria-label={name}
      aria-checked={on}
      onClick={change}
    >
      <i />
    </button>
  )
}
export function PersonaAccess({ query, reset }: { query: string; reset: () => void }) {
  const domain = useStudio((s) => s.app.business)
  const [team, change] = useState<Team>(domain ? teamName[domain] : 'Payables')
  return <TeamPolicy key={team} team={team} change={change} query={query} reset={reset} />
}
function TeamPolicy({
  team,
  change,
  query,
  reset,
}: {
  team: Team
  change: (team: Team) => void
  query: string
  reset: () => void
}) {
  const storage = 'studio.personas.' + team.toLowerCase() + '.v1'
  const roles = people.map(
    (person) => team + ' ' + (team === 'Payables' && person === 'Employee' ? 'Explorer' : person),
  )
  const [plan, update] = useState(() => load(team, storage))
  const [baseline, saved] = useState(() => JSON.stringify(plan))
  const [tab, select] = useState(0)
  const [pillar, choose] = useState<(typeof domains)[number]>(team === 'Payables' ? 'ERP' : team)
  const [object, pick] = useState<(typeof resources)[number]>(resources[0])
  const [action, act] = useState<(typeof permissions)[number]>('Read')
  const [person, who] = useState<(typeof people)[number]>('Employee')
  const [trigger, when] = useState<(typeof triggers)[number]>('Schedule')
  const { builder: b, run, service: s } = plan
  const patch = (delta: Partial<Policy['builder']>) => update({ ...plan, builder: { ...b, ...delta } })
  const service = (delta: Partial<Policy['service']>) => update({ ...plan, service: { ...s, ...delta } })
  const dirty = JSON.stringify(plan) !== baseline
  const validAccount = /^[a-zA-Z0-9_.@-]{1,100}$/.test(s.subject)
  const ready =
    (validAccount || (!s.enabled && !s.subject)) && (!s.triggers.includes('Schedule') || s.schedule)
  const results = [
    matches(
      query,
      'Builder',
      'Product pillars',
      'Run visibility',
      ...resources,
      ...domains,
      ...permissions,
    ),
    matches(query, 'Run access', team, ...people, ...roles),
    matches(query, 'Service account', 'ORA_DR_BATCH_JOB_MANAGER_DUTY', ...triggers),
  ]
  if (!results.some(Boolean)) return <NoMatches reset={reset} />
  const view = results[tab] ? tab : results.indexOf(true)
  const checks: [string, boolean][] =
    view === 0
      ? [
          [tr('Product pillars') + ' · ' + pillar, b.pillars.includes(pillar)],
          [tr(object) + ' · ' + tr(action), b.resources[object].includes(action)],
        ]
      : view === 1
        ? [
            [roles[people.indexOf(person)], run[person]],
            [tr('Agent team') + ' · ' + team, run[person]],
          ]
        : [
            [tr('Service account'), validAccount && s.enabled],
            [tr('Run access') + ' · ' + tr(trigger), s.triggers.includes(trigger)],
            ...(trigger === 'Schedule'
              ? [[tr('Scheduling privilege'), s.schedule] as [string, boolean]]
              : []),
          ]
  const permitted = checks.every(([, pass]) => pass)
  function save() {
    try {
      localStorage.setItem(storage, JSON.stringify(plan))
      saved(JSON.stringify(plan))
      notify('Draft saved on this device')
    } catch {
      notify('Browser storage unavailable. Export JSON to keep a copy.')
    }
  }
  return (
    <div className="personaEditor">
      <section className="personaMain">
        <label className="teamPolicySelect">
          {tr('Agent team')}
          <select value={team} onChange={(e) => change(teams[e.target.selectedIndex])}>
            {teams.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <div className="personTabs">
          {tabs.map(([title, I], i) => (
            <button key={title} aria-pressed={view === i} hidden={!results[i]} onClick={() => select(i)}>
              <I />
              {tr(title)}
            </button>
          ))}
        </div>
        <motion.div
          className="personaSettings"
          key={view}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {view === 0 ? (
            <>
              <div className="personaLine">
                <h3>{tr('Product pillars')}</h3>
                <div className="pillarChoice">
                  <button
                    aria-pressed={b.pillars.length === domains.length}
                    onClick={() =>
                      patch({ pillars: b.pillars.length === domains.length ? [] : domains })
                    }
                  >
                    {tr('All')}
                  </button>
                  {domains.map((d) => (
                    <button
                      key={d}
                      aria-pressed={b.pillars.includes(d)}
                      onClick={() => patch({ pillars: toggle(b.pillars, d) })}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <table className="rights">
                <thead>
                  <tr>
                    <th>{tr('Resource')}</th>
                    {permissions.map((p) => (
                      <th key={p}>{tr(p)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resources.map((resource, i) => {
                    const Icon = symbols[i]
                    return (
                      <tr key={resource}>
                        <th scope="row">
                          <span>
                            <Icon />
                            {tr(resource)}
                          </span>
                        </th>
                        {permissions.map((p) => (
                          <td key={p}>
                            <input
                              type="checkbox"
                              aria-label={tr(resource) + ' · ' + tr(p)}
                              checked={b.resources[resource].includes(p)}
                              onChange={() =>
                                patch({
                                  resources: {
                                    ...b.resources,
                                    [resource]: toggle(b.resources[resource], p),
                                  },
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div className="personaLine">
                <h3>{tr('Run visibility')}</h3>
                <select
                  aria-label={tr('Run visibility')}
                  value={b.visibility}
                  onChange={(e) =>
                    patch({ visibility: e.target.value === 'All runs' ? 'All runs' : 'Own runs' })
                  }
                >
                  {['Own runs', 'All runs'].map((v) => (
                    <option key={v} value={v}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
              </div>
              {b.visibility === 'All runs' && (
                <small>
                  {team === 'Payables'
                    ? phrase(
                        'Requires Payables Monitor. Only aggregate counts and the last update are shared.',
                        'Cần vai trò Payables Monitor. Chỉ chia sẻ tổng số lượt và thời điểm cập nhật.',
                        'Payables Monitor が必要です。合計と最終更新日時のみ共有します。',
                        'يتطلب Payables Monitor. تتم مشاركة العدد وآخر تحديث فقط.',
                      )
                    : 'Studio Designer + ' +
                      team +
                      ' Monitor · ' +
                      phrase(
                        'Only rows allowed by Fusion',
                        'Chỉ bản ghi Fusion cho phép',
                        'Fusion が許可した行のみ',
                        'السجلات المسموح بها فقط',
                      )}
                </small>
              )}
            </>
          ) : view === 1 ? (
            <>
              <h3>
                {tr('Agent team')} · {team}
              </h3>
              <p>
                {phrase(
                  'Only assigned roles can start the agent team. Builder permissions never grant run access.',
                  'Chỉ vai trò được gán mới có thể chạy nhóm tác tử. Quyền thiết kế không cấp quyền chạy.',
                  '割り当てられたロールのみ実行できます。設計権限は実行を許可しません。',
                  'يمكن للأدوار المعينة فقط تشغيل الفريق. لا تمنح صلاحية التصميم حق التشغيل.',
                )}
                {team !== 'Payables' && (
                  <small className="teamPolicyRoles">
                    {team} Viewer · {team} Approver · {team} Monitor
                  </small>
                )}
              </p>
              {people.map((r, i) => (
                <div className="personaLine ruleLine" key={r}>
                  <span>
                    {tr(r)}
                    <small>{roles[i]}</small>
                  </span>
                  <Switch
                    name={tr(r)}
                    on={run[r]}
                    change={() => update({ ...plan, run: { ...run, [r]: !run[r] } })}
                  />
                </div>
              ))}
              <button className="separateLink" onClick={() => select(2)}>
                <Router />
                {tr('Configure automatic triggers')}
              </button>
            </>
          ) : (
            <>
              <div className="personaLine">
                <h3>{tr('Service account')}</h3>
                <Switch
                  name={tr('Service account')}
                  on={s.enabled}
                  change={() => service({ enabled: !s.enabled })}
                />
              </div>
              <label>
                {tr('Account ID')}
                <input
                  placeholder="svc-payables"
                  value={s.subject}
                  maxLength={100}
                  autoComplete="off"
                  onChange={(e) => service({ subject: e.target.value.trim() })}
                />
              </label>
              {s.enabled && !validAccount && (
                <small role="alert">{tr('Enter a service account ID.')}</small>
              )}
              <div className="personaLine ruleLine">
                <h3>{tr('Automatic triggers')}</h3>
                <div className="pillarChoice">
                  {triggers.map((t) => (
                    <button
                      key={t}
                      aria-pressed={s.triggers.includes(t)}
                      onClick={() => service({ triggers: toggle(s.triggers, t) })}
                    >
                      {tr(t)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="personaLine ruleLine">
                <span>
                  {tr('Scheduling privilege')}
                  <small>ORA_DR_BATCH_JOB_MANAGER_DUTY</small>
                </span>
                <Switch
                  name={tr('Scheduling privilege')}
                  on={s.schedule}
                  change={() => service({ schedule: !s.schedule })}
                />
              </div>
              <small>
                {phrase(
                  'The scheduling operator needs the batch duty. Each scheduled run checks the service identity and its assigned team independently.',
                  'Người lập lịch cần quyền quản lý tác vụ. Mỗi lần chạy đều kiểm tra riêng danh tính dịch vụ và nhóm được gán.',
                  'スケジュール管理者にはバッチ権限が必要です。実行時にサービスの ID とチームを個別に確認します。',
                  'يتطلب إعداد الجدول صلاحية إدارة المهام. يتم التحقق من هوية الخدمة والفريق عند كل تشغيل.',
                )}
              </small>
            </>
          )}
        </motion.div>
      </section>
      <aside className="accessPreview">
        <h3>
          <ShieldCheck />
          {tr('Access preview')}
        </h3>
        {view === 0 ? (
          <div className="previewFields">
            <select
              aria-label={tr('Test pillar')}
              value={pillar}
              onChange={(e) => choose(domains[e.target.selectedIndex])}
            >
              {domains.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label={tr('Test resource')}
              value={object}
              onChange={(e) => pick(resources[e.target.selectedIndex])}
            >
              {resources.map((t) => (
                <option key={t} value={t}>
                  {tr(t)}
                </option>
              ))}
            </select>
            <select
              aria-label={tr('Test permission')}
              value={action}
              onChange={(e) => act(permissions[e.target.selectedIndex])}
            >
              {permissions.map((t) => (
                <option key={t} value={t}>
                  {tr(t)}
                </option>
              ))}
            </select>
          </div>
        ) : view === 1 ? (
          <select
            aria-label={tr('Persona')}
            value={person}
            onChange={(e) => who(people[e.target.selectedIndex])}
          >
            {people.map((t) => (
              <option key={t} value={t}>
                {tr(t)}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label={tr('Trigger')}
            value={trigger}
            onChange={(e) => when(triggers[e.target.selectedIndex])}
          >
            {triggers.map((t) => (
              <option key={t} value={t}>
                {tr(t)}
              </option>
            ))}
          </select>
        )}
        <div className="decision" role="status" data-allowed={permitted}>
          <strong>
            {permitted ? <Check /> : <LockKeyhole />}
            {tr(permitted ? 'Allowed in plan' : 'Denied in plan')}
          </strong>
          {checks.map(([item, pass]) => (
            <span key={item}>
              {pass ? <Check /> : <X />}
              {item}
            </span>
          ))}
        </div>
        <div className="authority">
          <BookOpenCheck />
          <p>
            {phrase(
              'Fusion checks the caller’s token and row security for each REST request. This draft grants no live access.',
              'Fusion kiểm tra token của người gọi và quyền trên từng bản ghi khi gọi REST. Bản nháp không cấp quyền thật.',
              'Fusion は REST 呼び出しごとにトークンと行レベルの権限を確認します。この下書きは権限を付与しません。',
              'يتحقق Fusion من رمز المتصل وأمان الصفوف مع كل طلب REST. لا تمنح المسودة وصولاً فعلياً.',
            )}
          </p>
        </div>
      </aside>
      <div className="accessButtons">
        <small>
          {tr(dirty ? 'Unsaved changes' : 'Local only')} · {team}
        </small>
        <button disabled={!dirty} onClick={() => update(schema.parse(JSON.parse(baseline)))}>
          {tr('Discard')}
        </button>
        <button
          disabled={!ready}
          onClick={() =>
            saveFile(
              team === 'Payables' ? 'payables-access.json' : team + '.json',
              JSON.stringify(plan, null, 2),
            )
          }
        >
          <Download />
          {tr('Export JSON')}
        </button>
        <button className="primary" onClick={save} disabled={!dirty || !ready}>
          <Save />
          {tr('Save draft')}
        </button>
      </div>
    </div>
  )
}
