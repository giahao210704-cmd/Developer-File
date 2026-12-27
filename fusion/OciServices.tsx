import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { useQuietMotion } from './motion'
import { AudioLines, Eye, Files, Languages, LoaderCircle, Play, ShieldCheck } from 'lucide-react'
import { locale, tr } from './locale'
import { transcribe } from './speech'
import { z } from 'zod'

const icons = [Languages, AudioLines, Eye, Files]
const labels: Record<string, string> = {
  language: 'Language',
  speech: 'Speech',
  vision: 'Vision',
  document_understanding: 'Document Understanding',
  language_detection: 'Language detection',
  sentiment_analysis: 'Sentiment analysis',
  key_phrase_extraction: 'Key phrases',
  named_entity_recognition: 'Named entities',
  text_classification: 'Text classification',
  translation: 'Translation',
  custom_model: 'Custom classifier',
  health_nlp: 'Health NLP',
  pii_phi_detection: 'PII / PHI',
  live_transcribe: 'Live transcription',
  profanity_filter: 'Profanity filter',
  image_analysis: 'Image analysis',
  video_analysis: 'Video analysis',
  text_extraction: 'Text extraction',
  table_extraction: 'Table extraction',
  key_value_extraction: 'Key-value extraction',
  document_classification: 'Document classification',
}
async function encode(file: File) {
  if (file.size > 3000000) throw Error()
  const bytes = new Uint8Array(await file.arrayBuffer())
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384)
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(raw)
}
export function OciServices({
  services,
  enabled,
  access,
  getToken,
  onText,
}: {
  services: Record<string, string[]>
  enabled: string[]
  access: ReactNode
  getToken: () => string
  onText: (text: string) => void
}) {
  const [service, select] = useState('language')
  const reduced = useQuietMotion()
  const [op, pick] = useState(services.language[0])
  const [text, write] = useState('')
  const [file, attach] = useState<File>()
  const [result, show] = useState('')
  const [target, translate] = useState(locale().split('-')[0])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  const live = op === 'live_transcribe'
  const job = op === 'video_analysis' || op === 'profanity_filter'
  const inline = service === 'document_understanding' || op === 'image_analysis'
  const allowed = enabled.includes(op)
  function change(next: string) {
    pick(next)
    fail('')
    show('')
    attach(undefined)
    write('')
  }
  async function run() {
    const token = getToken()
    if (!token || /^sk-/i.test(token)) return fail('Use a gateway token, never a model key.')
    const task = new AbortController()
    running.current = task
    fail('')
    show('')
    wait(true)
    async function send() {
      const body = {
        operation: op,
        locale: locale(),
        ...(inline
          ? { file: await encode(file!) }
          : job
            ? { object: text.trim() }
            : live
              ? {}
              : { text, target }),
      }
      const res = await fetch('/api/devops/oci', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        signal: task.signal,
        body: JSON.stringify(body),
      })
      if (!res.ok) throw Error()
      const payload = z
        .object({ operation: z.literal(op), result: z.record(z.string(), z.unknown()) })
        .parse(await res.json())
      return payload.result
    }
    try {
      if (live) await transcribe(send, show, task.signal)
      else show(JSON.stringify(await send(), null, 2))
    } catch {
      if (!task.signal.aborted) fail('OCI request failed. Check permissions, region and input.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="arOci">
      <div className="arServices">
        {Object.keys(services).map((s, i) => {
          const Icon = icons[i] ?? Files
          return (
            <button
              disabled={busy}
              aria-pressed={service === s}
              key={s}
              onClick={() => {
                select(s)
                change(services[s][0])
              }}
            >
              <Icon />
              {tr(labels[s])}
            </button>
          )
        })}
      </div>
      <div className="arOperations">
        {services[service].map((id) => (
          <button key={id} disabled={busy} aria-pressed={op === id} onClick={() => change(id)}>
            {tr(labels[id])}
          </button>
        ))}
      </div>
      <motion.div
        key={op}
        initial={reduced ? false : { opacity: 0.4, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h3>
          OCI {tr(labels[service])} · {tr(labels[op])}
        </h3>
        {!allowed ? (
          <small>
            <ShieldCheck />
            {tr('Not configured')} · {tr('Enable this operation on the server.')}
          </small>
        ) : (
          access
        )}
        {live ? (
          <p>{tr('Stream microphone audio to OCI for up to two minutes.')}</p>
        ) : inline ? (
          <label className="arSelect">
            {service === 'vision' ? 'PNG, JPEG' : 'PDF, PNG, JPEG'} · 3 MB
            <input
              key={op}
              type="file"
              disabled={busy || !allowed}
              accept={
                service === 'vision' ? 'image/png,image/jpeg' : 'application/pdf,image/png,image/jpeg'
              }
              onChange={(e) => {
                attach(e.target.files?.[0])
                show('')
              }}
            />
          </label>
        ) : job ? (
          <label className="arSelect">
            {tr('Create an OCI job from Object Storage')} · studio-input/
            <input
              value={text}
              disabled={busy || !allowed}
              placeholder={service === 'vision' ? 'file.mp4' : 'file.wav'}
              onChange={(e) => {
                write(e.target.value)
                show('')
              }}
            />
          </label>
        ) : (
          <>
            <textarea
              rows={4}
              aria-label={tr('Input')}
              placeholder={tr('Input')}
              value={text}
              disabled={busy || !allowed}
              maxLength={5000}
              onChange={(e) => {
                write(e.target.value)
                show('')
              }}
            />
            {op === 'translation' && (
              <label>
                {tr('Target language')}{' '}
                <select
                  disabled={busy}
                  value={target}
                  onChange={(e) => {
                    translate(e.target.value)
                    show('')
                  }}
                >
                  {['en', 'vi', 'ja', 'ar', 'fr', 'es', 'de', 'zh'].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <button
          className="btn primary"
          disabled={
            !allowed || (!busy && !live && (inline ? !file || file.size > 3000000 : !text.trim()))
          }
          onClick={() => (busy ? running.current?.abort() : void run())}
        >
          {busy ? <LoaderCircle className="opsWorking" /> : <Play />}
          {tr(busy ? 'Stop' : job ? 'Create job' : 'Run with OCI')}
        </button>
        {error && <p role="alert">{tr(error)}</p>}
        {result && (
          <>
            <pre role="status">{result}</pre>
            {!busy && !job && !['health_nlp', 'pii_phi_detection'].includes(op) && (
              <button className="btn" onClick={() => onText(result.slice(0, 4000))}>
                {tr('Review in chat')}
                {result.length > 4000 ? ' · 4000' : ''}
              </button>
            )}
          </>
        )}
      </motion.div>
    </div>
  )
}
