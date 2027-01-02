import { COLOURS, type Colour } from '../people/clothes.ts'
import type { HomeModelId } from './property.ts'

/** Floors are measured in squares, half a metre on each side. */
export const SQUARE = 0.5

export type RoomKind = 'main' | 'lounge' | 'kitchen' | 'bedroom' | 'small'

interface Area {
  x: number
  y: number
  w: number
  d: number
}

/** The far walls are at y = 0 (the back) and x = 0 (the side), and are the two you can see. */
export interface Shell {
  w: number
  d: number
  /** Where the kitchen units are. */
  fitted: Area[]
  /** Kept clear so the door opens. */
  door: Area
  /** The part of the side wall with the window in it, from one y to another. */
  window: [from: number, to: number]
}

export const SHELLS: Record<RoomKind, Shell> = {
  main: {
    w: 10,
    d: 8,
    fitted: [{ x: 0, y: 0, w: 4, d: 1 }],
    door: { x: 8, y: 0, w: 2, d: 2 },
    window: [3, 7],
  },
  lounge: { w: 10, d: 8, fitted: [], door: { x: 8, y: 0, w: 2, d: 2 }, window: [2, 6] },
  kitchen: {
    w: 8,
    d: 7,
    fitted: [{ x: 0, y: 0, w: 5, d: 1 }],
    door: { x: 6, y: 0, w: 2, d: 2 },
    window: [2, 5],
  },
  bedroom: { w: 8, d: 7, fitted: [], door: { x: 6, y: 0, w: 2, d: 2 }, window: [2, 5] },
  small: { w: 7, d: 6, fitted: [], door: { x: 5, y: 0, w: 2, d: 2 }, window: [2, 5] },
}

export interface Room {
  kind: RoomKind
  name: string
}

/** The rooms in each kind of home. A thing's place names its room by position in this list. */
export const ROOMS: Record<HomeModelId, Room[]> = {
  studio: [{ kind: 'main', name: 'main room' }],
  flat: [
    { kind: 'main', name: 'living room' },
    { kind: 'bedroom', name: 'bedroom' },
  ],
  family: [
    { kind: 'main', name: 'living room' },
    { kind: 'bedroom', name: 'big bedroom' },
    { kind: 'small', name: 'small bedroom' },
  ],
  house: [
    { kind: 'lounge', name: 'living room' },
    { kind: 'kitchen', name: 'kitchen' },
    { kind: 'bedroom', name: 'big bedroom' },
    { kind: 'small', name: 'attic bedroom' },
  ],
}

/** What having something at home is good for. */
export type Use = 'sleep' | 'sit' | 'calm' | 'company' | 'play'

export interface FurnitureModel {
  name: string
  /** Who makes it, for the things people buy by name. */
  brand?: string
  /** Whether its colour is part of what people call it. */
  coloured?: boolean
  price: number
  /** Squares along its back, then squares from back to front. */
  size: [w: number, d: number]
  /** In kilos. */
  weight: number
  /** Too tall to go in front of a picture. */
  tall?: boolean
  /** Lies flat, so other things can stand on it. */
  flat?: boolean
  /** Hangs on a wall. */
  hangs?: boolean
  /** Looks right with its back to a wall. */
  hugs?: boolean
  /** How much it does for a home, from 0 to 3. */
  cosy: number
  uses: Use[]
  /** How many people can sleep in it. */
  sleeps?: number
  /** Where it belongs, best first. */
  rooms: RoomKind[]
}

const LIVING: RoomKind[] = ['lounge', 'main']
const SLEEPING: RoomKind[] = ['bedroom', 'small', 'main']
const ANYWHERE: RoomKind[] = ['lounge', 'main', 'bedroom', 'small', 'kitchen']

export const FURNITURE = {
  bed: { name: 'bed', price: 140, size: [2, 4], weight: 35, hugs: true, cosy: 1, uses: ['sleep'], sleeps: 1, rooms: SLEEPING },
  double_bed: { name: 'double bed', price: 240, size: [3, 4], weight: 60, hugs: true, cosy: 2, uses: ['sleep'], sleeps: 2, rooms: SLEEPING },
  sofa: { name: 'sofa', coloured: true, price: 220, size: [4, 2], weight: 55, hugs: true, cosy: 3, uses: ['sit', 'calm'], rooms: LIVING },
  armchair: { name: 'armchair', coloured: true, price: 110, size: [2, 2], weight: 25, hugs: true, cosy: 2, uses: ['sit', 'calm'], rooms: [...LIVING, 'bedroom'] },
  table: { name: 'round table', price: 80, size: [2, 2], weight: 25, cosy: 1, uses: ['sit'], rooms: ['kitchen', 'main', 'lounge'] },
  chair: { name: 'chair', price: 25, size: [1, 1], weight: 5, cosy: 0, uses: ['sit'], rooms: ['kitchen', 'main', 'lounge', 'bedroom', 'small'] },
  coffee_table: { name: 'coffee table', price: 40, size: [2, 1], weight: 12, cosy: 1, uses: [], rooms: LIVING },
  desk: { name: 'desk', price: 95, size: [3, 1], weight: 30, hugs: true, cosy: 1, uses: [], rooms: ['bedroom', 'small', 'lounge', 'main'] },
  bookshelf: { name: 'bookshelf', price: 90, size: [2, 1], weight: 40, tall: true, hugs: true, cosy: 2, uses: ['calm'], rooms: ['lounge', 'main', 'small', 'bedroom'] },
  drawers: { name: 'chest of drawers', price: 85, size: [2, 1], weight: 35, hugs: true, cosy: 1, uses: [], rooms: [...SLEEPING, 'lounge'] },
  wardrobe: { name: 'wardrobe', price: 130, size: [3, 1], weight: 60, tall: true, hugs: true, cosy: 1, uses: [], rooms: SLEEPING },
  tv: { name: 'TV', brand: 'Ganivo', price: 260, size: [3, 1], weight: 25, hugs: true, cosy: 2, uses: ['company'], rooms: [...LIVING, 'bedroom'] },
  radio: { name: 'radio', brand: 'Ganivo', price: 45, size: [1, 1], weight: 6, hugs: true, cosy: 1, uses: ['company'], rooms: ['kitchen', 'main', 'lounge', 'bedroom', 'small'] },
  piano: { name: 'piano', price: 600, size: [3, 1], weight: 110, tall: true, hugs: true, cosy: 3, uses: ['calm', 'company'], rooms: LIVING },
  lamp: { name: 'floor lamp', price: 30, size: [1, 1], weight: 5, tall: true, hugs: true, cosy: 1, uses: [], rooms: ANYWHERE },
  plant: { name: 'plant', price: 18, size: [1, 1], weight: 6, hugs: true, cosy: 1, uses: ['calm'], rooms: ANYWHERE },
  rug: { name: 'rug', coloured: true, price: 60, size: [4, 3], weight: 8, flat: true, cosy: 2, uses: [], rooms: ['lounge', 'main', 'bedroom', 'small'] },
  picture: { name: 'picture', price: 35, size: [2, 1], weight: 2, hangs: true, hugs: true, cosy: 1, uses: [], rooms: ANYWHERE },
  toy_box: { name: 'toy box', price: 30, size: [2, 1], weight: 8, hugs: true, cosy: 1, uses: ['play'], rooms: ['small', 'bedroom', 'main', 'lounge'] },
  teddy: { name: 'teddy bear', price: 15, size: [1, 1], weight: 1, hugs: true, cosy: 1, uses: ['play'], rooms: ['small', 'bedroom', 'main'] },
} as const satisfies Record<string, FurnitureModel>

export type FurnitureId = keyof typeof FURNITURE

export const furnitureOf = (kind: FurnitureId): FurnitureModel => FURNITURE[kind]

/** Which way something faces: 0 has its back to the back wall, 1 to the side wall, 2 and 3 to the ones you can't see. */
export type Turn = 0 | 1 | 2 | 3

/** Where something stands. `x` and `y` are its corner furthest from you. */
export interface Spot {
  room: number
  x: number
  y: number
  turn: Turn
}

export interface Thing {
  id: number
  kind: FurnitureId
  colour: Colour
  /** Someone's id, or `CITY_OWNER` for the second-hand stall. */
  owner: string
  /** Where it stands in the owner's home. Null while it's packed away. */
  spot: Spot | null
  /** When its owner got it. */
  since: number
  /** Who gave it to them or left it to them. */
  from?: { id: string; name: string }
  /** The payment it was bought with in the shop. Nobody can sell it or give it away. */
  parcel?: string
}

/** Something at home, as the handler of anyone who lives there sees it. */
export interface ThingView {
  id: number
  kind: FurnitureId
  colour: Colour
  spot: Spot | null
  owner: string
  from: string | null
}

type Kind = Pick<Thing, 'kind' | 'colour'>

/** What people call something at home: "green sofa", "desk". */
export function thingName({ kind, colour }: Kind) {
  if (kind === 'plant') return `plant in a ${COLOURS[colour].name} pot`

  const { name, coloured } = furnitureOf(kind)

  return coloured ? `${COLOURS[colour].name} ${name}` : name
}

/** "gold lamp", "mint radio", for sets that are all about the colour. */
export const colouredName = ({ kind, colour }: Kind) => `${COLOURS[colour].name} ${furnitureOf(kind).name}`

/** The squares something covers. */
export function areaOf(kind: FurnitureId, { x, y, turn }: Pick<Spot, 'x' | 'y' | 'turn'>): Area {
  const [w, d] = FURNITURE[kind].size

  return turn % 2 ? { x, y, w: d, d: w } : { x, y, w, d }
}

export const overlap = (a: Area, b: Area) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d

const onWindow = (shell: Shell, { x, y, d }: Area) => x === 0 && y < shell.window[1] && y + d > shell.window[0]

/** Whether two things would be in each other's way. */
function clash(a: FurnitureId, b: FurnitureId) {
  const [one, two] = [furnitureOf(a), furnitureOf(b)]

  if (one.hangs || two.hangs) return !!((one.hangs || one.tall) && (two.hangs || two.tall))

  return !!one.flat === !!two.flat
}

/** Whether something can go in a spot, with everything else left where it is. */
export function fits(model: HomeModelId, others: Pick<Thing, 'kind' | 'spot'>[], kind: FurnitureId, spot: Spot) {
  const room = ROOMS[model][spot.room]

  if (!room || ![spot.x, spot.y].every(Number.isInteger)) return false

  const shell = SHELLS[room.kind]
  const area = areaOf(kind, spot)
  const { hangs, flat } = furnitureOf(kind)

  if (spot.x < 0 || spot.y < 0 || spot.x + area.w > shell.w || spot.y + area.d > shell.d) return false
  if (hangs && !((spot.turn === 0 && spot.y === 0) || (spot.turn === 1 && spot.x === 0))) return false
  if (hangs && spot.turn === 1 && onWindow(shell, area)) return false
  if (!flat && overlap(area, shell.door)) return false
  if (shell.fitted.some((f) => overlap(area, f))) return false

  return !others.some(
    (o) => o.spot?.room === spot.room && clash(kind, o.kind) && overlap(area, areaOf(o.kind, o.spot)),
  )
}

/** Whether something tall would block the light. */
export const blocksWindow = (room: RoomKind, kind: FurnitureId, spot: Spot) =>
  !!furnitureOf(kind).tall && onWindow(SHELLS[room], areaOf(kind, spot))

/** Whether something stands under the window. */
export const underWindow = (room: RoomKind, kind: FurnitureId, spot: Spot) =>
  onWindow(SHELLS[room], areaOf(kind, spot))
