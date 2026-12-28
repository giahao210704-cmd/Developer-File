import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Database,
  HardDrive,
  CloudUpload,
  CloudDownload,
  Ellipsis,
  FileDiff,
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
import { useRef, useState, type ReactNode } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { tr } from './locale'
import { check, definition, uid, type DocumentTemplate, type App } from './schema'
import { activate, currentApp, edit, go, modal, set, undo, useStudio } from './store'
import { Icon, Logo, Window } from './ui'

export function DockMenu() {
  const app = useStudio((s) => s.app)
  const [expanded, expand] = useState<'formats' | 'more'>()
  const formats = expanded === 'formats'
  const templateButton = useRef<HTMLDivElement>(null)
  const moreButton = useRef<HTMLDivElement>(null)
  const docs = app.documents ?? []
  const starter = !docs.length && app.comms[0]
  function document(intent: { type: DocumentTemplate['type'] } | { id: string } | { message: string }) {
    go('documents')
    set({ docIntent: intent })
  }
  return (
    <Menu.Root modal={false} onOpenChange={() => expand(undefined)}>
      <Menu.Trigger className="dockTrigger" aria-label={tr('App menu')} title={tr('App menu')}>
        <GalleryVerticalEnd />
        <ChevronUp />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side="top"
          align="start"
          alignOffset={-44}
          sideOffset={13}
          collisionPadding={8}
          className="appTray"
          onEscapeKeyDown={(e) => {
            if (!expanded) return
            e.preventDefault()
            expand(undefined)
            ;(formats ? templateButton : moreButton).current?.focus()
          }}
        >
          <div className="trayHeading">
            <Menu.Label>{tr('App')}</Menu.Label>
            <Menu.Item
              ref={moreButton}
              aria-label={tr('Application menu')}
              title={tr('Application menu')}
              aria-expanded={expanded === 'more'}
              onSelect={(e) => {
                e.preventDefault()
                expand(expanded === 'more' ? undefined : 'more')
              }}
            >
              <Ellipsis />
            </Menu.Item>
          </div>
          <Menu.Item className="trayWorkspace" onSelect={() => go('workspace')}>
            <Monitor />
            {tr('My Workspace')}
          </Menu.Item>
          {expanded === 'more' && (
            <Menu.Group>
              <Menu.Item onSelect={() => modal('delivery')}>
                <FileDiff />
                {tr('Review changes')}
              </Menu.Item>
              <Menu.Item onSelect={() => modal('patterns')}>
                <LayoutTemplate />
                {tr('Templates & models')}
              </Menu.Item>
              <Menu.Item onSelect={() => modal('versions')}>
                <Database />
                {tr('Application versions')}
              </Menu.Item>
            </Menu.Group>
          )}
          <div className="trayHeading">
            <Menu.Label>{tr('Actions')}</Menu.Label>
            <Menu.Item
              aria-label={tr('Action Editor')}
              title={tr('Action Editor')}
              onSelect={() => go('actions')}
            >
              <Plus />
            </Menu.Item>
          </div>
          {app.actions?.length ? (
            app.actions.map((a) => (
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
            ))
          ) : (
            <Menu.Item className="trayEmpty" onSelect={() => go('actions')}>
              {tr('Create custom actions for your agents')}
            </Menu.Item>
          )}
          <div className="trayHeading">
            <Menu.Label>{tr('Templates')}</Menu.Label>
            <Menu.Item
              ref={templateButton}
              aria-expanded={formats}
              onSelect={(e) => {
                e.preventDefault()
                expand(formats ? undefined : 'formats')
              }}
            >
              <Plus />
              {tr('New Template')}
              <ChevronDown />
            </Menu.Item>
            {formats && (
              <Menu.Group className="formatPicker" aria-label={tr('New Template')}>
                {(['PowerPoint', 'PDF', 'Email', 'Text'] as const).map((type) => (
                  <Menu.Item key={type} onSelect={() => document({ type })}>
                    {tr(type)}
                  </Menu.Item>
                ))}
              </Menu.Group>
            )}
          </div>
          {docs.map((doc) => (
            <Menu.Item key={doc.id} onSelect={() => document({ id: doc.id })}>
              <FileText />
              {doc.name}
            </Menu.Item>
          ))}
          {starter && (
            <Menu.Item
              title={tr('Use an existing communication to start a template.')}
              onSelect={() => document({ message: starter.id })}
            >
              <FileText />
              {tr(starter.title)}
            </Menu.Item>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function PublishDock({
  builder = false,
  runtime,
  released = false,
}: {
  builder?: boolean
  runtime?: ReactNode
  released?: boolean
}) {
  const { past, future, app } = useStudio()
  const [fold, toggle] = useState(false)
  const invalid = builder && check(app).length > 0
  const label = tr(builder ? 'App framework' : 'Studio home')
  const Tag = builder ? 'div' : 'footer'
  return (
    <Tag
      className={builder ? 'publishStrip' : 'miniDock publishStrip'}
      role={builder ? 'group' : undefined}
      aria-label={tr('Workspace controls')}
    >
      <button
        className={builder ? 'dockBrand frameworkOpen' : 'dockBrand'}
        title={label}
        aria-label={label}
        onClick={() => (builder ? modal('framework') : go('home'))}
      >
        <Logo />
      </button>
      <DockMenu />
      {!fold && (
        <>
          <i />
          {runtime ?? (
            <>
              <Icon i={Undo2} name="Undo" on={() => undo()} disabled={!past.length} />
              <Icon i={Redo2} name="Redo" on={() => undo(true)} disabled={!future.length} />
              <i />
              <button
                className="dockPreview"
                aria-label={tr('Preview')}
                title={tr('Preview')}
                onClick={() => go('preview')}
              >
                <Play />
              </button>
              {builder && (
                <button
                  className="dockReview"
                  title={tr('Review changes')}
                  aria-label={tr('Review changes')}
                  onClick={() => modal('delivery')}
                >
                  <FileDiff />
                  <span>{tr('Review')}</span>
                </button>
              )}
            </>
          )}
          {!released && (
            <button
              className="releaseFlow"
              disabled={invalid}
              onClick={() => modal(check(app).length ? 'validate' : 'publish')}
            >
              {tr('Publish')}
            </button>
          )}
        </>
      )}
      <button
        aria-label={tr(fold ? 'Expand toolbar' : 'Collapse toolbar')}
        title={tr(fold ? 'Expand toolbar' : 'Collapse toolbar')}
        aria-expanded={!fold}
        onClick={() => toggle(!fold)}
      >
        {fold ? <ChevronsUp /> : <ChevronsDown />}
      </button>
    </Tag>
  )
}

const endpoint = '/api/fusion/applications'
type HistoryResult = {
  storage: 'sqlite' | 'adb'
  volume?: {
    cpu?: string
    partition?: string
    fs?: string
    archive: boolean
    media?: string
    folder?: string
    file?: string
    mode?: string
  }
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
  const archive = useMutation({
    mutationFn: async ({ id, upload }: { id: string; upload: boolean }) => {
      const url = endpoint + '?archive=' + encodeURIComponent(id)
      if (upload) {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
        if (!res.ok || (await res.json()).verified !== id) throw Error()
        return
      }
      const result = await request<{ app: App }>('?archive=' + encodeURIComponent(id))
      const copy = definition.parse(result.app)
      if (check(copy).length) throw Error()
      return copy
    },
    onSuccess: (copy) => {
      if (copy) activate({ ...copy, id: uid() })
    },
  })
  const volume = history.data?.volume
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
          {volume && (
            <>
              {volume.cpu && <div className="volumeLine">CPU · {volume.cpu}</div>}
              {volume.media && (
                <div className="volumeLine">
                  <HardDrive />
                  {[volume.media, volume.partition, volume.fs].filter(Boolean).join(' → ')}{' '}
                  {volume.file && (
                    <bdi dir="ltr">
                      /{volume.folder}/{volume.file}
                    </bdi>
                  )}{' '}
                  {volume.mode && <code>{volume.mode}</code>}
                </div>
              )}
              <div className="volumeLine">
                <CloudUpload />
                OCI Object Storage · {tr(volume.archive ? 'Configured' : 'Not configured')}
              </div>
            </>
          )}
          {archive.isSuccess && <p role="status">{tr('Archive verified')}</p>}
          {archive.isError && <p role="alert">{tr('Unable to verify archive')}</p>}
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
            <div className="archiveItem" key={v.snapshot}>
              <button className="record" disabled={op.isPending} onClick={() => op.mutate(v.snapshot)}>
                <FolderOpen />
                <strong>{v.name}</strong>
                <small>{v.created}</small>
              </button>
              {volume?.archive && (
                <>
                  <Icon
                    i={CloudUpload}
                    name="Archive to OCI"
                    disabled={archive.isPending}
                    on={() => archive.mutate({ id: v.snapshot, upload: true })}
                  />
                  <Icon
                    i={CloudDownload}
                    name="Open OCI copy"
                    disabled={archive.isPending}
                    on={() => archive.mutate({ id: v.snapshot, upload: false })}
                  />
                </>
              )}
            </div>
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
      {(history.isFetching || op.isPending || archive.isPending) && <div className="skeleton" />}
    </Window>
  )
}
