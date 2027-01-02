import { useEffect, useState } from 'react'
import type { ThemeName } from './themes.ts'

export interface Settings {
  theme: ThemeName
  hints: boolean
  bubbles: boolean
  overlay: boolean
  /** Whether the map's zoom and turn buttons show. */
  controls: boolean
  /** Whether the game opens where the handler left it, instead of on their main character. */
  resume: boolean
  /** Who the needs and money at the edge of the screen belong to. */
  star: string
  /** Only set when someone types in a different world's address. */
  server: string
  /** Keeps this device signed in. */
  token: string
}

const KEY = 'singularity-never'
const START: Settings = { theme: 'sky', hints: true, bubbles: true, overlay: true, controls: true, resume: true, star: '', server: '', token: '' }

function read(): Settings {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }
  } catch {
    return START
  }
}

export function useSettings() {
  const [settings, set] = useState(read)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      return
    }
  }, [settings])

  return [settings, (some: Partial<Settings>) => set((s) => ({ ...s, ...some }))] as const
}

const BUILT_IN =
  (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim() ||
  (import.meta.env.DEV ? 'http://localhost:8787' : '')

/** Accepts "play.example.com" or a full address, and gives back a WebSocket address. */
export function socketAddress(typed: string): string | null {
  const raw = typed.trim() || BUILT_IN

  if (!raw) return null

  try {
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(raw)
    const url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `${local ? 'http' : 'https'}://${raw}`)

    if (!/^(https?|wss?):$/.test(url.protocol)) return null

    return `${/^(https|wss):$/.test(url.protocol) ? 'wss' : 'ws'}://${url.host}/`
  } catch {
    return null
  }
}
