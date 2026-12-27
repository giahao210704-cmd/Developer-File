import { useRef, useState, useEffect } from 'react'
import { ArrowUp, Mic, MicOff, Paperclip } from 'lucide-react'
import { tr, locale } from './locale'
import { Logo } from './ui'

interface Speech {
  lang: string
  start: () => void
  abort: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onend: () => void
  onerror: () => void
}
type Engine = new () => Speech
export function PromptInput({
  prompt,
  change,
  submit,
}: {
  prompt: string
  change: (s: string) => void
  submit: () => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const voice = useRef<Speech | null>(null)
  const [recording, listen] = useState(false)
  const [problem, fail] = useState('')
  useEffect(
    () => () => {
      voice.current?.abort()
    },
    [],
  )
  function microphone() {
    if (recording) {
      voice.current?.abort()
      return
    }
    const engines = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine }
    const Engine = engines.SpeechRecognition || engines.webkitSpeechRecognition
    if (!Engine) {
      fail(tr('Voice input is unavailable in this browser.'))
      return
    }
    try {
      const rec = (voice.current = new Engine())
      rec.lang = locale()
      rec.onresult = (e) => change((prompt + ' ' + e.results[0][0].transcript).trim().slice(0, 4000))
      rec.onerror = () => fail(tr('Voice input is unavailable in this browser.'))
      rec.onend = () => listen(false)
      fail('')
      rec.start()
      listen(true)
    } catch {
      listen(false)
      fail(tr('Voice input is unavailable in this browser.'))
    }
  }
  return (
    <>
      <form
        className="newPrompt naturalPrompt"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Logo />
        <textarea
          aria-label={tr('Describe your application')}
          placeholder={tr('Describe your application')}
          maxLength={4000}
          value={prompt}
          rows={2}
          onChange={(e) => {
            fail('')
            change(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <input
          hidden
          ref={file}
          type="file"
          accept=".txt,.md"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 16000 || !/[.](txt|md)$/i.test(f.name)) throw Error()
              const value = [prompt, await f.text()].filter(Boolean).join('\n')
              if (value.length > 4000) throw Error()
              change(value)
              fail('')
            } catch {
              fail(tr('Choose a TXT or Markdown brief of up to 4,000 characters.'))
            }
          }}
        />
        <div className="briefActions">
          {recording && (
            <span className="dictationWave" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
          <button
            type="button"
            title={tr('Attach a brief')}
            aria-label={tr('Attach a brief')}
            onClick={() => file.current?.click()}
          >
            <Paperclip />
          </button>
          <button
            type="button"
            title={tr('Dictate')}
            aria-label={tr('Dictate')}
            aria-pressed={recording}
            onClick={microphone}
          >
            {recording ? <MicOff /> : <Mic />}
          </button>
          <button title={tr('Generate application')} aria-label={tr('Generate application')}>
            <ArrowUp />
          </button>
        </div>
      </form>
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}
