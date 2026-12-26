import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { tr } from './locale'

// Keep rows together as a panel changes size. Hidden pages stay mounted so
// charts, unsaved fields, sortable IDs and the keyboard focus order survive.
export function PageFrame({
  children,
  items,
  label,
  focus,
}: {
  children: ReactNode
  items: string
  label: string
  focus?: string
}) {
  const track = useRef<HTMLDivElement>(null)
  const [pages, index] = useState([0]),
    [position, choose] = useState(0)
  const current = Math.min(position, pages.length - 1)
  useLayoutEffect(() => {
    const content = track.current!
    let rows: HTMLElement[] = []
    function measure() {
      const height = content.parentElement!.clientHeight
      if (!height) return
      const start = content.getBoundingClientRect().top
      const pages = [0]
      const groups = new Map<number, number>()
      for (const child of rows) {
        if (!child.offsetHeight) continue
        let top = child.offsetTop
        let parent = child.offsetParent as HTMLElement | null
        while (parent && parent !== content) {
          top += parent.offsetTop
          parent = parent.offsetParent as HTMLElement | null
        }
        if (!parent) top = Math.round(child.getBoundingClientRect().top - start)
        groups.set(top, Math.max(groups.get(top) || 0, child.offsetHeight))
      }
      for (const [top, size] of Array.from(groups).sort((a, b) => a[0] - b[0])) {
        const from = pages[pages.length - 1]
        if (top + size - from > height && top - from > 35) pages.push(top)
        while (top + size - pages[pages.length - 1] > height + 1)
          pages.push(pages[pages.length - 1] + height)
      }
      index((prev) => (prev.join() === pages.join() ? prev : pages))
      const opened = rows.find((x) => x.matches('details[open]'))
      if (focus || opened) {
        const item = opened || rows.find((x) => x.dataset.slot === focus)
        if (item) {
          const y = Math.round(item.getBoundingClientRect().top - start)
          choose(Math.max(0, pages.filter((p) => p <= y).length - 1))
        }
      }
    }
    const resize = new ResizeObserver(measure)
    function watch() {
      resize.disconnect()
      rows = Array.from(content.querySelectorAll<HTMLElement>(items))
      resize.observe(content.parentElement!)
      rows.forEach((el) => resize.observe(el))
      measure()
    }
    const updates = new MutationObserver(watch)
    updates.observe(content, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    })
    watch()
    return () => {
      resize.disconnect()
      updates.disconnect()
    }
  }, [items, focus])
  return (
    <div className="framePages" aria-label={tr(label)}>
      <div
        className="frameClip"
        style={{
          clipPath: pages[current + 1]
            ? 'inset(0 0 max(0px, calc(100% - ' + (pages[current + 1] - pages[current]) + 'px)) 0)'
            : undefined,
        }}
        onFocus={(e) => {
          const frame = e.currentTarget.getBoundingClientRect(),
            target = e.target.getBoundingClientRect()
          if (target.top < frame.top - 1 || target.bottom > frame.bottom + 1) {
            const y = target.top - track.current!.getBoundingClientRect().top
            choose(Math.max(0, pages.filter((p) => p <= y).length - 1))
          }
        }}
      >
        <div className="frameTrack" ref={track} style={{ top: -pages[current] }}>
          {children}
        </div>
      </div>
      {pages.length > 1 && (
        <div className="canvasPages">
          <button
            aria-label={tr('Previous') + ' · ' + tr(label)}
            disabled={!current}
            onClick={() => choose(current - 1)}
          >
            <ChevronLeft />
          </button>
          <span aria-live="polite">
            {current + 1} / {pages.length}
          </span>
          <button
            aria-label={tr('Next') + ' · ' + tr(label)}
            disabled={current + 1 === pages.length}
            onClick={() => choose(current + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
}
