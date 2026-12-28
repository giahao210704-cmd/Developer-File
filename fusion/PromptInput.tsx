import { PromptTools } from './PromptTools'
import { useRef, useState, useEffect } from 'react'
import { ArrowUp, Mic, MicOff } from 'lucide-react'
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
          title={tr('Describe your application')}
          maxLength={4000}
          value={prompt}
          rows={1}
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
        <div className="briefActions">
          <PromptTools
            value={prompt}
            change={change}
            dictation={
              <button
                type="button"
                title={tr('Dictate')}
                aria-label={tr('Dictate')}
                aria-pressed={recording}
                onClick={microphone}
              >
                {recording ? <MicOff /> : <Mic />}
                {tr('Dictate')}
              </button>
            }
          />
          <button title={tr('Generate application')} aria-label={tr('Generate application')}>
            <ArrowUp />
          </button>
        </div>
      </form>
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}
