import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import { gsap } from 'gsap'

// Durations in seconds. Keep CSS transitions on the same cadence as React.
export const timing = {
  instant: 0.08,
  hover: 0.15,
  panel: 0.24,
  page: 0.25,
  reflow: 0.3,
  widget: 0.3,
  stagger: 0.055,
  number: 0.6,
  chart: 0.4,
  stage: 0.18,
  ease: [0.2, 0.7, 0.25, 1] as const,
}
const query = '(prefers-reduced-motion: reduce)'
function observe(callback: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
export function useQuietMotion() {
  return useSyncExternalStore(
    observe,
    () => window.matchMedia(query).matches,
    () => true,
  )
}

// Scoped transforms only. Don't make prompts or other React state drive SVG updates.
export function usePaperMotion<T extends HTMLElement>(root: RefObject<T | null>, enabled = true) {
  const quiet = useQuietMotion()
  useEffect(() => {
    const scene = root.current
    if (!scene || quiet || !enabled) return
    const context = gsap.context(() => {
      const petals = scene.querySelectorAll('[data-petal]')
      const flocks = scene.querySelectorAll('[data-flock]')
      const loop = gsap.timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } })
      if (petals.length)
        loop.to(
          petals,
          {
            duration: 9,
            stagger: 0.7,
            transformOrigin: '85% 90%',
            rotation: (i) => (i % 2 ? 1.65 : -2.1),
            x: (i) => (i % 2 ? 5 : -4),
          },
          0,
        )
      if (flocks.length)
        loop.to(
          flocks,
          { duration: 6.5, y: (i) => (i % 2 ? '+=8' : '-=9'), x: '-=13', opacity: 0.68, stagger: 1.15 },
          0,
        )
      const sync = () => {
        const stop = document.hidden || !!scene.querySelector('textarea:focus')
        scene.toggleAttribute('data-still', stop)
        loop.paused(stop)
      }
      sync()
      document.addEventListener('visibilitychange', sync)
      scene.addEventListener('focusin', sync)
      scene.addEventListener('focusout', sync)
      return () => {
        document.removeEventListener('visibilitychange', sync)
        scene.removeEventListener('focusin', sync)
        scene.removeEventListener('focusout', sync)
        scene.removeAttribute('data-still')
      }
    }, scene)
    return () => context.revert()
  }, [root, quiet, enabled])
}

// Never invent a milestone. Buffer a burst just long enough for individual
// events to paint, and leave slower responses visible until the next event.
export function revealStage(signal: AbortSignal, quiet: boolean) {
  if (quiet || document.hidden || signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, timing.stage * 1000)
    signal.addEventListener('abort', finish, { once: true })
  })
}
