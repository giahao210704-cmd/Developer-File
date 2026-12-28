import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import { tr } from './locale'

// Read position belongs to the conversation, independently of the canvas.
// The jump control takes its own row so it never covers a message or input.
export function useConversationScroll() {
  const feed = useRef<HTMLDivElement>(null)
  const anchored = useRef(true)
  const [reading, setReading] = useState(false)
  function latest() {
    const el = feed.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    const el = feed.current
    if (!el) return
    // Mobile rotation and an approval receipt can resize the thread without
    // a new message. Keep the tail visible only while the reader follows it.
    const follow = () => {
      if (anchored.current) latest()
    }
    follow()
    const observer = new ResizeObserver(follow)
    observer.observe(el)
    if (el.lastElementChild) observer.observe(el.lastElementChild)
    return () => observer.disconnect()
  })
  return {
    feed,
    onScroll() {
      const el = feed.current
      if (el && el.clientHeight) {
        anchored.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 12
        setReading(!anchored.current)
      }
    },
    jump: reading && (
      <button
        type="button"
        className="jumpReply"
        onClick={() => {
          anchored.current = true
          setReading(false)
          latest()
        }}
      >
        <ArrowDown />
        {tr('Jump to latest reply')}
      </button>
    ),
    follow: () => {
      anchored.current = true
      setReading(false)
    },
  }
}
