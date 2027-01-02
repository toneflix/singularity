import { useCallback, useEffect, useRef, useState } from 'react'

/** Someone to show on the map. Asking again makes a new one. */
export interface Found {
  id: string
  /** Stays as far away as the view is now. */
  wide?: boolean
}

/** What the map has to know to take a handler to someone, however it's drawn. */
export interface Guide {
  /** Moves the view towards someone, and says whether it's there yet. */
  approach(id: string, seconds: number): boolean
  travelling(id: string): boolean
}

/** How long someone stays marked once they've been found, in seconds. */
const MARKED = 5

/** Goes to someone, and stays with them until they arrive or the map is moved by hand. */
export function useFollow(found: Found | null, guide: Guide) {
  const [marked, setMarked] = useState<string | null>(null)
  const following = useRef(false)
  /** Whoever was found last, until the handler looks for something else. */
  const tracked = useRef<string | null>(null)
  const latest = useRef(guide)

  latest.current = guide

  useEffect(() => {
    tracked.current = found?.id ?? null
    if (!found) return setMarked(null)

    const { id } = found
    let last = performance.now()
    let rested = 0
    let frame = 0

    const step = (at: number) => {
      const seconds = Math.min(Math.max(0, at - last) / 1000, 0.1)
      const there = !following.current || latest.current.approach(id, seconds)

      last = at
      rested = there && !latest.current.travelling(id) ? rested + seconds : 0
      if (rested > MARKED) return setMarked(null)

      frame = requestAnimationFrame(step)
    }

    following.current = true
    setMarked(id)
    frame = requestAnimationFrame(step)

    return () => cancelAnimationFrame(frame)
  }, [found])

  const letGo = useCallback(() => void (following.current = false), [])

  return { marked, letGo, tracked }
}
