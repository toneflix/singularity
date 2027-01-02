import type { Embrace } from '../people/embraces.ts'
import type { Bustle, Kerbed, Trip } from './outings.ts'
import type { PlaceId } from './places.ts'
import type { PersonGlance } from '../types.ts'

/** Where a handler is looking on the map: a spot on the ground, and how far off they are, in metres. */
export interface Gaze {
  x: number
  z: number
  far: number
  /** Someone to show wherever they are. */
  find: string | null
}

/** Closer than `street`, everyone there is shown. Closer than `neighbourhood`, people who matter are too. */
export const CLOSENESS = { street: 62, neighbourhood: 150 } as const

/** What the map starts with, before anyone has moved it. */
export const WHOLE_CITY: Gaze = { x: 0, z: 0, far: 260, find: null }

/** The people a handler can see on the map from where they're looking. */
export interface CrowdView {
  /** When this was true, by the server's clock. */
  at: number
  people: PersonGlance[]
  /** Who's named from far away as well: the handler's own, and whoever matters to them. */
  named: string[]
  /** The trips people have set off on lately, oldest first, by their id. */
  trips: Record<string, Trip[]>
  /** What people have left at the kerb or at a pier, by their id. */
  kerbs: Record<string, Kerbed[]>
  /** Which spot people stand on, when they're out somewhere, by their id. */
  spots: Record<string, number>
  /** Couples making out in the open. */
  embraces: Embrace[]
  /** The homes this handler can see inside. */
  homes: string[]
  /** How many more are at each place. */
  rest: Partial<Record<PlaceId, number>>
  /** How full the streets have been lately, oldest first. */
  bustle: Bustle[]
}

/** The most people one question about who they are can name. */
export const WHO_MAX = 60
