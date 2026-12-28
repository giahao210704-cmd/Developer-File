import { useState, useRef, useEffect, useId, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { AudioLines, Paperclip, X, LoaderCircle } from 'lucide-react'
import { Logo } from './ui'
import { tr } from './locale'

export function AskBrand({
  children,
  name,
  current,
}: {
  children: ReactNode
  name: string
  current: string
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  return (
    <>
      <button
        type="button"
        className="promptBrand"
        popoverTarget={id}
        aria-label={tr(name)}
        title={tr(name) + ' · ' + tr(current)}
        onClick={(event) => {
          const el = panel.current
          if (!el) return
          const r = event.currentTarget.getBoundingClientRect()
          const width = Math.min(294, window.innerWidth - 24)
          el.style.width = width + 'px'
          el.style.left = Math.max(12, Math.min(r.x, window.innerWidth - width - 12)) + 'px'
          const above = r.top > window.innerHeight / 2
          el.style.top = above ? 'auto' : r.bottom + 8 + 'px'
          el.style.bottom = above ? window.innerHeight - r.top + 8 + 'px' : 'auto'
        }}
      >
        <Logo />
      </button>
      <div
        className="promptPopover"
        id={id}
        popover="auto"
        ref={panel}
        onClick={(e) => {
          if ((e.target as Element).closest('button')) panel.current?.hidePopover()
        }}
        onChange={(e) => {
          if (!(e.target instanceof HTMLSelectElement) || e.target.value !== 'file_search')
            panel.current?.hidePopover()
        }}
      >
        <strong>{tr(name)}</strong>
        {children}
      </div>
    </>
  )
}

type Tools = {
  value: string
  change: (text: string) => void
  max?: number
  disabled?: boolean
  dictation?: ReactNode
}
const base = '/api/fusion/applications?speech='
const audio: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
}
export function PromptTools(props: Tools) {
  const [type, open] = useState<'text' | 'speech'>()
  if (!props.value.trim() || props.disabled) return null
  return (
    <>
      <span className="actionPair">
        <button
          type="button"
          className="auxTool"
          title={tr('Attach file')}
          aria-label={tr('Attach file')}
          onClick={() => open('text')}
        >
          <Paperclip />
        </button>
        <button
          type="button"
          className="auxTool"
          title="OCI Speech"
          aria-label="OCI Speech"
          onClick={() => open('speech')}
        >
          <AudioLines />
        </button>
      </span>
      {type && <SourceDialog {...props} speech={type === 'speech'} close={() => open(undefined)} />}
    </>
  )
}
function SourceDialog({
  value,
  change,
  max = 4000,
  speech,
  close,
  dictation,
}: Tools & { speech: boolean; close: () => void }) {
  const [file, choose] = useState<File>()
  const [text, preview] = useState('')
  const [error, warn] = useState('')
  const [available, allow] = useState<boolean>()
  const [busy, wait] = useState(false)
  const [ticket, track] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => {
    const check = new AbortController()
    if (speech) {
      if (!location.protocol.startsWith('http')) allow(false)
      else
        void fetch(base + 'capabilities', {
          cache: 'no-store',
          signal: AbortSignal.any([check.signal, AbortSignal.timeout(8000)]),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => allow(d?.enabled === true))
          .catch(() => allow(false))
    }
    return () => {
      check.abort()
      task.current?.abort()
    }
  }, [speech])
  const remaining = max - value.length - 1
  const ext = (f: File) => f.name.split('.').at(-1)?.toLowerCase() ?? ''
  async function select(f?: File) {
    choose(undefined)
    warn('')
    preview('')
    track('')
    if (!f) return
    if (speech) {
      if (!Object.hasOwn(audio, ext(f)) || f.size > 32 * 1024 * 1024 || f.size < 12)
        return warn('Choose audio or video up to 32 MB.')
      choose(f)
      return
    }
    if (!/\.(txt|md|csv|json)$/i.test(f.name) || f.size > 64000)
      return warn('Choose a text file up to 64 KB.')
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()).trim()
      if (!content || content.includes('\u0000')) throw Error()
      preview(content)
    } catch {
      warn('Unable to read file')
    }
  }
  async function transcribe() {
    if (!file || !available || busy) return
    const controller = new AbortController()
    task.current = controller
    const { signal } = controller
    warn('')
    wait(true)
    try {
      let id = ticket
      if (!id) {
        const r = await fetch(base + 'start', {
          method: 'POST',
          headers: { 'Content-Type': audio[ext(file)] },
          body: file,
          signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
        })
        if (!r.ok) throw Error()
        id = (await r.json()).ticket
        if (!/^[a-f0-9]{32}$/.test(id)) throw Error()
        track(id)
      }
      for (let i = 0; i < 100; i++) {
        signal.throwIfAborted()
        if (i) await new Promise((resolve) => setTimeout(resolve, Math.min(i * 1000, 6000)))
        const r = await fetch(base + id, {
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        })
        if (!r.ok) throw Error()
        const result = await r.json()
        if (result.status === 'completed' && typeof result.text === 'string' && result.text.trim()) {
          preview(result.text)
          return
        }
        if (result.status !== 'processing') throw Error()
      }
      warn('Check status')
    } catch {
      if (!signal.aborted) warn('Could not verify transcription.')
    } finally {
      if (!signal.aborted) wait(false)
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="shade mediaShade" />
        <Dialog.Content
          className="window stack sourceDialog"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') e.stopPropagation()
          }}
        >
          <div className="row">
            <Dialog.Title>{speech ? 'OCI Speech' : tr('Attach file')}</Dialog.Title>
            <Dialog.Close type="button" className="icon" aria-label={tr('Close')}>
              <X />
            </Dialog.Close>
          </div>
          <Dialog.Description>
            {speech
              ? tr(
                  'Transcribe an audio or video file. Review the text before adding it to your request.',
                )
              : tr('Preview text on this device before adding it to your request.')}
          </Dialog.Description>
          <label className="field">
            {speech ? 'MP3, WAV, FLAC, M4A, MP4, MOV · 32 MB' : 'TXT, MD, CSV, JSON · 64 KB'}
            <input
              type="file"
              disabled={busy}
              accept={speech ? '.mp3,.wav,.flac,.m4a,.mp4,.mov' : '.txt,.md,.csv,.json'}
              onChange={(e) => void select(e.target.files?.[0])}
            />
          </label>
          {speech && (
            <>
              <small role="status">
                {tr(
                  available === undefined
                    ? 'Checking connection'
                    : available
                      ? 'Transcribe sends this file to OCI Object Storage and Speech.'
                      : 'OCI Speech is not configured. No file was uploaded.',
                )}
              </small>
              <div className="row">
                {dictation}
                {!text && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void transcribe()}
                    disabled={!available || !file || busy}
                  >
                    {busy && <LoaderCircle className="opsWorking" />}
                    {tr(busy ? 'Transcribing' : ticket ? 'Check status' : 'Transcribe')}
                  </button>
                )}
              </div>
            </>
          )}
          {error && <p role="alert">{tr(error)}</p>}
          {(text || (!speech && !error)) && (
            <label className="field">
              {tr('Review text')}
              <textarea value={text} rows={6} onChange={(e) => preview(e.target.value)} />
              <small>
                {text.trim().length} / {Math.max(remaining, 0)}
              </small>
            </label>
          )}
          <button
            type="button"
            disabled={!text.trim() || text.trim().length > remaining || busy}
            className="btn primary"
            onClick={() => {
              change(value + ' ' + text.trim())
              close()
            }}
          >
            {tr('Add to prompt')}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
