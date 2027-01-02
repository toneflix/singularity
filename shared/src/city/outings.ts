import type { PlaceId } from './places.ts'
import type { Bay, Parks } from './streets.ts'
import { hourOf } from './time.ts'
import type { Riding } from '../property/vehicles.ts'
import { isWet, type Weather } from './weather.ts'

/** How far behind the server's clock the city is shown, in milliseconds, so news gets there before it's needed. */
export const BEHIND = 600

/** Where someone was or went, and what they came in. */
export interface Whereabouts {
  place: PlaceId
  riding: Riding | null
}

/** Someone's way from one place to another. Everyone who sees it is told the same. */
export interface Trip {
  /** When they set off, by the server's clock. */
  at: number
  from: PlaceId
  to: PlaceId
  /** What they ride or drive, or null when they walk. */
  riding: Riding | null
  /** They're in somebody else's taxi. */
  passenger: boolean
  /** Where they get in and out. */
  start: Bay | null
  end: Bay | null
}

/** Something standing at the kerb or at a pier that belongs to someone. */
export interface Kerbed {
  vehicle: string
  parks: Parks
  bay: Bay
}

/** How full the streets are since a moment on the server's clock, from 0 to 1. */
export interface Bustle {
  since: number
  share: number
}

/** What people go out to sea in when they don't have a boat. */
export const ROWING: Riding = { model: 'motorboat', colour: 'white' }

/** What takes someone from one place to another, if they don't walk. */
export function rideBetween(from: Whereabouts, to: Whereabouts): Riding | null {
  if (from.place === 'sea') return from.riding ?? ROWING

  return to.riding ?? (to.place === 'sea' ? ROWING : null)
}

export const vehicleOf = ({ model, colour }: Riding) => `${model}-${colour}`

export const parksAs = (vehicle: string): Parks =>
  /boat/.test(vehicle) ? 'boat' : /bicycle|scooter/.test(vehicle) ? 'bike' : 'car'

/** How full the streets are at this time of day, in this weather. */
export function bustleAt(time: number, weather: Weather) {
  const h = hourOf(time)
  const hour = h < 5 ? 0.15 : h < 7 ? 0.5 : h < 20 ? 1 : h < 23 ? 0.55 : 0.3

  return hour * (isWet(weather) ? 0.6 : 1)
}

/** Numbers from 0 to 1 that look random, but are always the same for the same key. */
export function seeded(...key: number[]) {
  let state = key.reduce((hash, n) => Math.imul(hash ^ (n | 0), 0x9e3779b1) ^ (hash >>> 15), 0x2545f491)

  return () => {
    state = (state + 0x6d2b79f5) | 0

    let t = Math.imul(state ^ (state >>> 15), 1 | state)

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
