import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import { tr } from './locale'

// Read position belongs to the conversation, independently of the canvas.
// The jump control takes its own row so it never covers a message or input.
export function useConversationScroll() {
  const feed = useRef<HTMLDivElement>(null)
  const [reading, setReading] = useState(false)
  function latest() {
    const el = feed.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    if (!reading) latest()
  })
  return {
    feed,
    onScroll() {
      const el = feed.current
      if (el && el.clientHeight) setReading(el.scrollHeight - el.clientHeight - el.scrollTop > 24)
    },
    jump: reading && (
      <button
        type="button"
        className="jumpReply"
        onClick={() => {
          setReading(false)
          latest()
        }}
      >
        <ArrowDown />
        {tr('Jump to latest reply')}
      </button>
    ),
    follow: () => setReading(false),
  }
}
