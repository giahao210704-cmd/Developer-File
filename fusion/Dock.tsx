import { DeliveryButton } from './Delivery'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  FolderOpen,
  GalleryVerticalEnd,
  GitBranch,
  LayoutTemplate,
  Monitor,
  Play,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react'
import { useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { tr } from './locale'
import { check, definition, uid, type DocumentTemplate, type App } from './schema'
import { activate, currentApp, edit, go, modal, set, undo, useStudio } from './store'
import { Icon, Logo, Window } from './ui'

export function DockMenu() {
  const app = useStudio((s) => s.app)
  const [formats, show] = useState(false)
  function document(intent: { type: DocumentTemplate['type'] } | { id: string }) {
    go('documents')
    set({ docIntent: intent })
  }
  return (
    <Menu.Root modal={false} onOpenChange={() => show(false)}>
      <Menu.Trigger className="dockTrigger" aria-label={tr('App menu')} title={tr('App menu')}>
        <GalleryVerticalEnd />
        <ChevronUp />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" align="start" sideOffset={12} collisionPadding={10} className="appTray">
          <Menu.Label>{tr('App')}</Menu.Label>
          <Menu.Item onSelect={() => go('workspace')}>
            <Monitor />
            {tr('My Workspace')}
          </Menu.Item>
          <Menu.Item onSelect={() => modal('patterns')}>
            <LayoutTemplate />
            {tr('Templates & models')}
          </Menu.Item>
          <Menu.Item onSelect={() => modal('versions')}>
            <Database />
            {tr('Application versions')}
          </Menu.Item>
          <Menu.Label>{tr('Actions')}</Menu.Label>
          <Menu.Item onSelect={() => go('actions')}>
            <GitBranch />
            {tr('Action Editor')}
          </Menu.Item>
          {app.actions?.map((a) => (
            <Menu.Item
              key={a.id}
              onSelect={() => {
                edit({ nodes: structuredClone(a.nodes), edges: structuredClone(a.edges) })
                set({ selected: '' })
                go('actions')
              }}
            >
              <GitBranch />
              {a.name}
            </Menu.Item>
          ))}
          <Menu.Label>{tr('Templates')}</Menu.Label>
          <Menu.Item
            aria-expanded={formats}
            onSelect={(e) => {
              e.preventDefault()
              show(!formats)
            }}
          >
            <Plus />
            {tr('New Template')}
            <ChevronDown />
          </Menu.Item>
          {formats && (
            <Menu.Group className="formatPicker">
              {(['PowerPoint', 'PDF', 'Email', 'Text'] as const).map((type) => (
                <Menu.Item key={type} onSelect={() => document({ type })}>
                  {tr(type)}
                </Menu.Item>
              ))}
            </Menu.Group>
          )}
          {app.documents?.map((doc) => (
            <Menu.Item key={doc.id} onSelect={() => document({ id: doc.id })}>
              <FileText />
              {doc.name}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
export function MiniDock() {
  const { past, future, app } = useStudio()
  const [fold, toggle] = useState(false)
  return (
    <footer className="miniDock" aria-label={tr('Workspace controls')}>
      <button title={tr('AI Agent Studio')} aria-label={tr('Studio home')} onClick={() => go('home')}>
        <Logo />
      </button>
      <DockMenu />
      {!fold && <DeliveryButton />}
      {!fold && (
        <>
          <i />
          <Icon i={Undo2} name="Undo" on={() => undo()} disabled={!past.length} />
          <Icon i={Redo2} name="Redo" on={() => undo(true)} disabled={!future.length} />
          <i />
          <Icon i={Play} name="Preview" on={() => go('preview')} />
          <button
            className="releaseFlow"
            onClick={() => modal(check(app).length ? 'validate' : 'publish')}
          >
            {tr('Publish')}
          </button>
        </>
      )}
      <button
        aria-label={tr(fold ? 'Expand toolbar' : 'Collapse toolbar')}
        onClick={() => toggle(!fold)}
      >
        {fold ? <ChevronUp /> : <ChevronDown />}
      </button>
    </footer>
  )
}

const endpoint = '/api/fusion/applications'
type HistoryResult = {
  storage: 'sqlite' | 'adb'
  more: boolean
  versions: { snapshot: string; id: string; name: string; created: string }[]
}
async function request<T>(suffix: string, app?: App): Promise<T> {
  const res = await fetch(endpoint + suffix, {
    cache: 'no-store',
    ...(app
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(app) }
      : {}),
  })
  if (!res.ok || !res.headers.get('Content-Type')?.includes('application/json')) throw Error()
  return res.json()
}
export function Versions() {
  const app = useStudio(currentApp)
  const [offset, page] = useState(0)
  const online = location.protocol.startsWith('http')
  const history = useQuery({
    queryKey: ['app-versions', offset],
    enabled: online,
    retry: false,
    gcTime: 0,
    queryFn: () => request<HistoryResult>('?offset=' + offset),
  })
  const op = useMutation({
    mutationFn: async (snapshot?: string) => {
      if (snapshot) {
        const result = await request<{ app: App }>('?snapshot=' + snapshot)
        const copy = definition.parse(result.app)
        if (check(copy).length) throw Error()
        return copy
      }
      await request('', definition.parse(app))
    },
    onSuccess: (copy) => {
      if (copy) activate({ ...copy, id: uid() })
      else {
        page(0)
        void history.refetch()
      }
    },
  })
  const invalid = check(app).length > 0
  return (
    <Window title="Application versions">
      <h3>{app.name}</h3>
      {!online ? (
        <p>{tr('Offline')}</p>
      ) : history.isError ? (
        <p role="alert">{tr('Storage unavailable. Check access and database settings.')}</p>
      ) : history.data ? (
        <>
          <p>
            <Database /> {history.data.storage === 'adb' ? 'Autonomous Database · mTLS' : 'SQLite · DEV'}{' '}
            · {tr('Open a version as a new copy.')}
          </p>
          <button
            className="btn primary"
            disabled={invalid || op.isPending}
            onClick={() => op.mutate(undefined)}
          >
            {tr('Save version')}
          </button>
          {invalid && (
            <button className="link" onClick={() => modal('validate')}>
              {tr('Validate')}
            </button>
          )}
          {op.isError ? (
            <p role="alert">{tr('Check application and storage permissions.')}</p>
          ) : op.isSuccess ? (
            <p role="status">{tr('Version saved')}</p>
          ) : null}
          {history.data.versions.map((v) => (
            <button
              className="record"
              key={v.snapshot}
              disabled={op.isPending}
              onClick={() => op.mutate(v.snapshot)}
            >
              <FolderOpen />
              <strong>{v.name}</strong>
              <small>{v.created}</small>
            </button>
          ))}
          {!history.data.versions.length && <p>{tr('No saved versions')}</p>}
          {(offset > 0 || history.data.more) && (
            <div className="row">
              <button disabled={!offset} onClick={() => page(offset - 20)}>
                {tr('Previous')}
              </button>
              <button disabled={!history.data.more} onClick={() => page(offset + 20)}>
                {tr('Next')}
              </button>
            </div>
          )}
        </>
      ) : null}
      {(history.isFetching || op.isPending) && <div className="skeleton" />}
    </Window>
  )
}
