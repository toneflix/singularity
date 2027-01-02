import type { PlaceId } from './places.ts'
import type { HomeModelId } from '../property/property.ts'
import { gap, type Point } from './streets.ts'

interface Street {
  name: string
  /** What each front door leads to, from number 1 up. */
  homes: HomeModelId[]
  /** The numbers of the city's own homes, which are never sold. */
  kept: number[]
  /** The buildings they're in, each with the numbers on every floor from the ground up. */
  buildings: { x: number; wide: number; floors: number[][] }[]
}

/** Every street people live on. `x` is the middle of a building, in metres. */
export const STREETS = {
  harbour_row: {
    name: 'Harbour Row',
    homes: ['house', 'flat', 'flat', 'flat', 'flat', 'family', 'studio', 'flat'],
    kept: [],
    buildings: [
      { x: 42.2, wide: 6.8, floors: [[1], [1], [1], [1]] },
      { x: 50.55, wide: 9.9, floors: [[2], [3], [4]] },
      { x: 60.45, wide: 9.9, floors: [[5], [6], [7], [8]] },
    ],
  },
  mill_street: {
    name: 'Mill Street',
    homes: [
      'flat',
      'flat',
      'flat',
      'flat',
      'flat',
      'flat',
      'studio',
      'studio',
      'studio',
      'studio',
      'family',
      'family',
      'flat',
      'flat',
    ],
    kept: [7, 8],
    buildings: [
      { x: -59.6, wide: 11.6, floors: [[1], [2], [3], [4]] },
      { x: -48, wide: 11.6, floors: [[5], [6], [7, 8], [9, 10]] },
      { x: -36.4, wide: 11.6, floors: [[11], [12], [13], [14]] },
    ],
  },
  hill_flats: {
    name: 'Hill Flats',
    homes: [
      'family',
      'flat',
      'flat',
      'flat',
      'flat',
      'flat',
      'studio',
      'studio',
      'studio',
      'studio',
      'family',
      'family',
      'flat',
      'house',
    ],
    kept: [7, 8],
    buildings: [
      { x: -14, wide: 6.8, floors: [[14], [14], [14], [14]] },
      { x: -4.8, wide: 11.6, floors: [[1], [2], [3], [4], [5], [6]] },
      { x: 6.8, wide: 11.6, floors: [[7, 8], [9, 10], [11], [12], [13]] },
    ],
  },
} as const satisfies Partial<Record<PlaceId, Street>>

export type StreetId = keyof typeof STREETS

/** How far back every building people live in goes, in metres. */
export const HOME_DEPTH = 9.4

/** How far north of a street's front doors the middle of its buildings is. */
const SET_BACK = 1.4 + HOME_DEPTH / 2

/** The pavements outside, by how far south they are. */
const PAVEMENTS: Record<StreetId, number> = { harbour_row: -2.3, mill_street: -2.3, hill_flats: -74.3 }

/** Where a home is inside its building. */
export interface Unit {
  id: string
  name: string
  model: HomeModelId
}

/** A building with homes in it. */
export interface Building extends Point {
  id: string
  street: StreetId
  wide: number
  deep: number
  /** The homes on each floor, from the ground up. A house is on all of its floors. */
  floors: Unit[][]
}

const streetOf = (id: StreetId): Street => STREETS[id]

export const homeId = (street: StreetId, number: number) => `${street}-${number}`

/** Everywhere people live in Saltmere. */
export const BUILDINGS: Building[] = (Object.keys(STREETS) as StreetId[]).flatMap((street) => {
  const { name, homes, buildings } = streetOf(street)

  return buildings.map(({ x, wide, floors }, i) => ({
    id: `${street} ${i}`,
    street,
    x,
    z: PAVEMENTS[street] - SET_BACK,
    wide,
    deep: HOME_DEPTH,
    floors: floors.map((numbers) =>
      numbers.map((n) => ({ id: homeId(street, n), name: `${n} ${name}`, model: homes[n - 1]! })),
    ),
  }))
})

/** The building a home is in, and the lowest floor it's on. */
export function findHome(id: string) {
  for (const building of BUILDINGS) {
    const floor = building.floors.findIndex((units) => units.some((u) => u.id === id))

    if (floor >= 0) return { building, floor }
  }

  return null
}

/** How far outside a building's walls a spot is, or 0 inside them. */
export const outside = ({ x, z, wide, deep }: Building, at: Point) =>
  gap(
    { x: Math.max(0, Math.abs(at.x - x) - wide / 2), z: Math.max(0, Math.abs(at.z - z) - deep / 2) },
    { x: 0, z: 0 },
  )
