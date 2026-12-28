import { useState, useEffect, useRef } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  Check,
  Ellipsis,
  Maximize,
  Minimize,
  PanelLeft,
  Trash2,
  X,
  Database,
  Clock3,
} from 'lucide-react'
import { z } from 'zod'
import { notify } from './store'
import { Icon } from './ui'
import { tr } from './locale'
import type { RunReceipt } from './RunEvents'

export function FullScreen({ nav = false }: { nav?: boolean }) {
  const [wide, display] = useState(false)
  useEffect(() => {
    const sync = () =>
      display(Boolean(document.fullscreenElement || document.documentElement.dataset.focusMode))
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && document.documentElement.dataset.focusMode) {
        delete document.documentElement.dataset.focusMode
        sync()
      }
    }
    sync()
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', escape)
    document.addEventListener('studio-focus', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('studio-focus', sync)
    }
  }, [])
  async function toggle() {
    if (document.fullscreenElement)
      return document.exitFullscreen().catch(() => notify('Full screen unavailable'))
    const root = document.documentElement
    if (root.dataset.focusMode) delete root.dataset.focusMode
    else {
      try {
        await root.requestFullscreen()
        return
      } catch {
        root.dataset.focusMode = 'on'
        notify('Focus mode')
      }
    }
    document.dispatchEvent(new Event('studio-focus'))
  }
  const label = tr(wide ? 'Exit full screen' : 'Full screen')
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={wide}
      className={nav ? 'railFullscreen' : 'icon expandStudio'}
      onClick={() => void toggle()}
    >
      {wide ? <Minimize /> : <Maximize />}
      {nav && <span>{label}</span>}
    </button>
  )
}

const stored = z.tuple([
  z.string().max(3000),
  z.string().max(3000),
  z.enum(['build', 'actions', 'ask_oracle']),
])
const result = z.object({ revision: z.number().int(), turns: z.array(stored).max(12).optional() })
type Exchange = [string, string, string, RunReceipt?]

export function useChatMemory(scope: string) {
  const [messages, setMessages] = useState<Exchange[]>([])
  const [long, enable] = useState(false)
  const [busy, working] = useState(false)
  const revision = useRef(0)
  const online = typeof location !== 'undefined' && location.protocol.startsWith('http')
  async function change(operation: 'load' | 'save' | 'clear', items?: Exchange[]) {
    working(true)
    try {
      const turns = items
        ?.filter(([q]) => q.trim())
        .slice(-12)
        .map(([q, a, m]) => stored.parse([q, a, m]))
      const res = await fetch('/api/fusion/applications?memory=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ operation, scope, revision: revision.current, turns }),
      })
      if (!res.ok) throw Error()
      const state = result.parse(await res.json())
      revision.current = state.revision
      if (operation === 'load') {
        enable(true)
        if (state.turns?.length) setMessages(state.turns)
      }
      if (operation === 'clear') {
        setMessages([])
        enable(false)
      }
    } catch {
      notify('Memory unavailable. Check permissions or reload.')
    } finally {
      working(false)
    }
  }
  function append(turn: Exchange) {
    const next = [...messages.slice(-11), turn]
    setMessages(next)
    if (long) void change('save', next)
  }
  function clear() {
    if (long) void change('clear')
    else setMessages([])
  }
  return {
    messages,
    append,
    long,
    busy,
    online,
    clear,
    short: () => {
      enable(false)
      setMessages([])
    },
    load: () => void change('load'),
  }
}

export function ChatHeader({
  memory,
  locked,
  close,
  toggle,
}: {
  memory: ReturnType<typeof useChatMemory>
  locked: boolean
  close: () => void
  toggle: () => void
}) {
  const inactive = locked || memory.busy
  return (
    <div className="panelTitle memoryHead">
      <Menu.Root>
        <Menu.Trigger
          className="icon"
          aria-label={tr('Conversation options')}
          title={tr('Conversation options')}
        >
          <Ellipsis />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="menu memoryMenu" sideOffset={6} align="start" collisionPadding={10}>
            <Menu.RadioGroup
              value={memory.long ? 'long' : 'short'}
              onValueChange={(v) => {
                if (v === 'long' && !memory.long) memory.load()
                if (v === 'short' && memory.long) memory.short()
              }}
            >
              <Menu.RadioItem value="short" disabled={inactive}>
                <Clock3 />
                <span>
                  {tr('Short-term memory')}
                  <small>{tr('Until this panel closes')}</small>
                </span>
                <Menu.ItemIndicator>
                  <Check />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
              <Menu.RadioItem value="long" disabled={inactive || !memory.online}>
                <Database />
                <span>
                  {tr('Long-term memory')}
                  <small>{tr(memory.online ? '12 turns on the server · 7 days' : 'Offline')}</small>
                </span>
                <Menu.ItemIndicator>
                  <Check />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            </Menu.RadioGroup>
            <Menu.Separator />
            <Menu.Item onSelect={toggle}>
              <PanelLeft />
              {tr('Toggle floating chat')}
            </Menu.Item>
            <Menu.Item disabled={inactive || !memory.messages.length} onSelect={memory.clear}>
              <Trash2 />
              {tr(memory.long ? 'Delete saved conversation' : 'Clear conversation')}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <Icon i={X} name="Close build chat" on={close} />
    </div>
  )
}
