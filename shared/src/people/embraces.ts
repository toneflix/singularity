import type { PlaceId } from '../city/places.ts'

/** A couple making out. Everyone who sees it is told the same. */
export interface Embrace {
  /** When it begins, by the server's clock. */
  at: number
  who: [string, string]
  place: PlaceId
  /** The home they're in, or null when they're out. */
  home: string | null
  /** Where each of them stands when it begins, if they're out. */
  spots: [number, number] | null
  /** Whether it goes further, which happens behind a love bubble. */
  further: boolean
}

/** How long each part lasts, in seconds: coming together, making out, and the love bubble. */
export const EMBRACE = { meet: 9, kiss: 8, bubble: 1.8 } as const

/** When both of them move on, by the server's clock. Out in the city they walk back to where they stood. */
export const partsAt = ({ at, home, further }: Embrace) =>
  at + 1000 * (EMBRACE.meet + EMBRACE.kiss + (further ? EMBRACE.bubble : home ? 0 : EMBRACE.meet))
