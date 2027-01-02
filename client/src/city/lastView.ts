import type { View } from './Eye.ts'

/** What a handler was looking at when they left. */
export interface LastView {
  view: View
  /** The character they were following. */
  who: string | null
  /** The building that was open, and its floor. */
  inside: { building: string; floor: number } | null
}

const KEY = 'singularity-never-view'
const PARTS = ['x', 'z', 'far', 'turn', 'tilt'] as const

/** Keeps a handler's last view on this device. */
export class ViewKeeper {
  private kept = ''

  constructor(private readonly owner: string) {}

  /** The view to go back to, or null when this handler hasn't left one here. */
  read(): LastView | null {
    try {
      const { owner, view, who, inside } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LastView> & { owner?: string }

      if (owner !== this.owner || !view || !PARTS.every((k) => Number.isFinite(view[k]))) return null

      return { view, who: who ?? null, inside: inside ?? null }
    } catch {
      return null
    }
  }

  write(last: LastView) {
    const next = JSON.stringify({ owner: this.owner, ...last })

    if (next === this.kept) return

    try {
      localStorage.setItem(KEY, next)
      this.kept = next
    } catch {
      return
    }
  }
}
