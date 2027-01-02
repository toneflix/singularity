import { COLOURS, areaOf, furnitureOf, type IndoorsView, type Point, type ThingView } from '@singularity/shared'
import { wallOf } from '../../components/property/wallpaper.ts'
import type { Kit } from '../town/Kit.ts'
import { bedclothes, furnish } from './furniture.ts'
import { hasKitchen, kitchen, shelf } from './kitchen.ts'
import {
  DOOR_TALL,
  LARGER_HOME,
  LINTEL,
  SILL,
  STEP,
  STUB,
  TALL,
  THICK,
  facing,
  spotIn,
  within,
  type Plan,
  type Rect,
  type RoomAt,
  type Wall,
} from './plan.ts'

const PLASTER = '#efe6d6'
const CAP = '#fbf7ee'
const TRIM = '#f6efe2'
const TILE = ['#dfe9e8', '#c4d9d8'] as const
const KITCHEN_TILE = ['#ece4d4', '#8fb3ae'] as const
const BOARDS = {
  main: ['#b48a63', '#a77d57', '#bd966f'],
  bedroom: ['#cfae85', '#c4a178', '#d8ba93'],
  hall: ['#9d8068', '#94775f', '#a68a72'],
} as const

/** What a home that's nobody else's business looks like. */
const CLOSED = '#333a55'

/** Something in a home, and the room it's in. */
export interface Placed {
  thing: ThingView
  in: RoomAt
  /** Its middle, measured from the floor's far left corner. */
  at: Point
  /** The way it faces. */
  ahead: Point
  /** How much of the floor it covers. */
  covers: Rect
}

/** Everything in the rooms on a floor, out of what its homes have. */
export function placed(plan: Plan, homes: ReadonlyMap<string, IndoorsView>): Placed[] {
  return plan.rooms.flatMap((room) =>
    (homes.get(room.unit.id)?.things ?? []).flatMap((thing) => {
      if (thing.spot?.room !== room.room) return []

      const { x, y, w, d } = areaOf(thing.kind, thing.spot)
      const [a, b] = [spotIn(room, x, y), spotIn(room, x + w, y + d)]
      const covers = { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z), w: Math.abs(a.x - b.x), d: Math.abs(a.z - b.z) }

      return {
        thing,
        in: room,
        at: { x: covers.x + covers.w / 2, z: covers.z + covers.d / 2 },
        ahead: facing(room, thing.spot.turn),
        covers,
      }
    }),
  )
}

const flat = (k: Kit, { x, z, w, d }: Rect, y: number, colour: string, shine = 0) =>
  k.panel(w, d, x + w / 2, y - d / 2, z + d / 2, colour, { rx: -Math.PI / 2, shine })

function boards(k: Kit, { x, z, w, d }: Rect, y: number, colours: readonly string[]) {
  const count = Math.max(1, Math.round(d / 0.19))
  const deep = d / count

  flat(k, { x, z, w, d }, y - 0.004, '#6f4e36')
  for (let i = 0; i < count; i++)
    for (let at = -((i * 0.83) % 1.6), n = i; at < w; at += 1.6, n++) {
      const [from, to] = [Math.max(0, at), Math.min(w, at + 1.6)]

      if (to - from > 0.03)
        flat(k, { x: x + from, z: z + i * deep, w: to - from - 0.008, d: deep - 0.008 }, y, colours[(n * 7 + i) % colours.length]!, 0.06)
    }
}

function tiles(k: Kit, { x, z, w, d }: Rect, y: number, size: number, colours: readonly [string, string]) {
  const [across, down] = [Math.ceil(w / size - 0.01), Math.ceil(d / size - 0.01)]

  for (let i = 0; i < across; i++)
    for (let j = 0; j < down; j++) {
      const [left, top] = [i * size, j * size]

      flat(k, { x: x + left, z: z + top, w: Math.min(size, w - left), d: Math.min(size, d - top) }, y, colours[(i + j) % 2]!, 0.25)
    }
}

/** The floor itself, with the stairs and bathroom every home has. */
export function ground(k: Kit, plan: Plan, open: ReadonlySet<string>) {
  const { wide, deep, rooms, bath, stairs } = plan

  k.box(wide + THICK * 2, 0.1, deep + THICK * 2, wide / 2, -0.11, deep / 2, TRIM, { without: 'y' })
  boards(k, { x: 0, z: 0, w: wide, d: deep }, 0, BOARDS.hall)

  for (const room of rooms)
    if (open.has(room.unit.id)) {
      if (room.kind === 'kitchen') tiles(k, room, 0.012, STEP, KITCHEN_TILE)
      else boards(k, room, 0.012, room.kind === 'bedroom' || room.kind === 'small' ? BOARDS.bedroom : BOARDS.main)
    }

  steps(k, stairs)
  if (bath) bathroom(k, bath)
}

/** Stairs going up along the right-hand wall, towards the back. */
function steps(k: Kit, { x, z, w, d }: Rect) {
  const count = 11
  const deep = d / count

  for (let i = 0; i < count; i++) {
    const tall = ((i + 1) * TALL) / (count + 3)

    k.box(w, tall, deep, x + w / 2, 0, z + d - deep * (i + 0.5), '#e9dcc6')
    k.box(w, 0.04, deep + 0.03, x + w / 2, tall, z + d - deep * (i + 0.5) + 0.01, '#a8754a')
  }
  for (let i = 0; i < count; i++)
    k.box(0.035, 0.85, 0.035, x + 0.05, ((i + 1) * TALL) / (count + 3), z + d - deep * (i + 0.5), TRIM)

  const rise = TALL / (count + 3) / deep
  const long = d * Math.hypot(1, rise)

  k.box(0.07, 0.06, long, x + 0.05, 0.82 + (d * rise) / 2 + deep * rise * 0.5, z + d / 2, '#8a5a38', { rx: Math.atan(rise) })
  k.box(0.6, 0.02, 0.9, x + w / 2, 0.005, z + d + 0.6, '#7d6a8a')
}

function bathroom(k: Kit, room: Rect) {
  const { x, z, w } = room

  tiles(k, room, 0.012, 0.35, TILE)
  k.cushion(0.78, 0.6, 1.7, x + 0.48, 0.32, z + 0.98, CAP, { shine: 0.5 })
  k.cushion(0.58, 0.1, 1.46, x + 0.48, 0.6, z + 0.98, '#a9d5dc', { shine: 0.8 })
  k.post(0.018, 0.018, 0.24, x + 0.48, 0.58, z + 0.16, '#b9c3c8', { shine: 0.7, seg: 7 })
  k.post(0.07, 0.11, 0.72, x + w - 0.42, 0, z + 0.3, CAP, { shine: 0.4 })
  k.cushion(0.56, 0.18, 0.42, x + w - 0.42, 0.78, z + 0.28, CAP, { shine: 0.5 })
  k.box(0.9, 0.02, 0.6, x + w - 0.62, 0.014, z + 1.2, '#7fb0ad')
}

/** What's built into the rooms, and everything their people have put in them. */
export function contents(k: Kit, rooms: readonly RoomAt[], things: readonly Placed[]) {
  for (const room of rooms) if (hasKitchen(room.kind)) inRoom(k, room, () => kitchen(k, room.kind))

  for (const p of things) {
    if (furnitureOf(p.thing.kind).hangs) continue

    here(k, p, () => furnish(k, p.thing.kind, COLOURS[p.thing.colour].hex))
  }
}

export const isBed = ({ thing: { kind } }: Placed) => kind === 'bed' || kind === 'double_bed'

/** The bedclothes of one bed, with someone in it or without. */
export const cover = (k: Kit, p: Placed, asleep: boolean) =>
  here(k, p, () => bedclothes(k, p.thing.kind as 'bed' | 'double_bed', COLOURS[p.thing.colour].hex, asleep))

const here = (k: Kit, { at, ahead }: Placed, make: () => void) =>
  k.place(at.x, 0.014, at.z, Math.atan2(ahead.x, ahead.z), make, LARGER_HOME)

/** Builds something against a room's far wall, measured from its far left corner. */
export function inRoom(k: Kit, room: RoomAt, make: () => void) {
  const { x, z } = spotIn(room, 0, 0)

  k.place(x, 0.014, z, room.turn ? -Math.PI / 2 : 0, make, LARGER_HOME)
}

/** Whether something flat against a wall is on this one. */
function touches({ along, at, from, to }: Wall, spot: Point, ahead: Point) {
  const back = { x: spot.x - ahead.x * STEP, z: spot.z - ahead.z * STEP }
  const [u, v] = along === 'x' ? [back.x, back.z] : [back.z, back.x]

  return (along === 'x' ? ahead.z !== 0 : ahead.x !== 0) && Math.abs(v - at) < STEP * 0.75 && u > from && u < to
}

/** How much the pieces of a wall go into each other, so no light shows between them. */
const OVERLAP = 0.002

/** One wall at its full height, with its windows and whatever hangs on it, or only the bottom of it. */
export function raise(
  k: Kit,
  plan: Plan,
  wall: Wall,
  { full, facade, things, open }: { full: boolean; facade: string; things: readonly Placed[]; open: ReadonlySet<string> },
) {
  const { along, at, from, to, doors, windows, out } = wall
  const top = full ? TALL : STUB
  const rect = (room: Rect) => (along === 'x' ? [room.x, room.x + room.w] : [room.z, room.z + room.d]) as [number, number]
  const colourAt = (u: number, side: 1 | -1) => {
    const v = at + side * (THICK / 2 + 0.2)
    const spot = along === 'x' ? { x: u, z: v } : { x: v, z: u }

    if (out && (along === 'x' ? out.z : out.x) === side) return facade
    if (plan.bath && within(plan.bath, spot)) return TILE[0]

    const room = plan.rooms.find((r) => within(r, spot, 0.12))

    return room && open.has(room.unit.id) ? wallOf(room.unit.id, room.room) : PLASTER
  }
  const ends = [...plan.rooms, ...(plan.bath ? [plan.bath] : [])].flatMap(rect)
  const gaps = [...doors.map((g) => ({ ...g, door: true })), ...(full ? windows.map((g) => ({ ...g, door: false })) : [])]
  const marks = [from, to, ...ends, ...gaps.flatMap((g) => [g.at - g.wide / 2, g.at + g.wide / 2])]
    .filter((m) => m >= from && m <= to)
    .sort((a, b) => a - b)
  const runs: { a: number; b: number; gap: (typeof gaps)[number] | undefined; paint: string }[] = []

  for (let i = 1; i < marks.length; i++) {
    const [a, b] = [marks[i - 1]!, marks[i]!]
    const middle = (a + b) / 2
    const gap = gaps.find((g) => Math.abs(g.at - middle) < g.wide / 2)
    const paint = colourAt(middle, 1) + colourAt(middle, -1)
    const last = runs.at(-1)

    if (b - a < 0.005) continue
    if (last && last.gap === gap && last.paint === paint) last.b = b
    else runs.push({ a: last ? last.b : a, b, gap, paint })
  }

  // Walls that run away from you are built sideways, then turned.
  const [turn, front] = along === 'x' ? [0, 1 as const] : [-Math.PI / 2, -1 as const]
  const slab = (a: number, b: number, low: number, high: number) => {
    const middle = (a + b) / 2

    for (const s of [1, -1] as const)
      k.box(b - a + OVERLAP, high - low, THICK / 2, middle, low, (s * THICK) / 4, colourAt(middle, (s * front) as 1 | -1), {
        without: (s > 0 ? 'zy' : 'Zy') + (full && a > from ? 'x' : '') + (full && b < to ? 'X' : ''),
      })
  }
  const cap = (a: number, b: number) => k.box(b - a, 0.025, THICK, (a + b) / 2, top, 0, CAP, { without: 'y' })

  k.place(along === 'x' ? 0 : at, 0, along === 'x' ? at : 0, turn, () => {
    for (const { a, b, gap } of runs) {
      if (!gap) slab(a, b, 0, top)
      else {
        if (!gap.door) slab(a, b, 0, SILL)
        if (full) slab(a, b, gap.door ? DOOR_TALL : LINTEL, TALL)
      }
      if (!full && !gap) cap(a, b)
    }
    if (full) cap(from, to)

    for (const { at: u, wide } of doors) if (full) frame(k, u, wide, 0, DOOR_TALL)
    if (!full) return

    for (const { at: u, wide } of windows) {
      frame(k, u, wide, SILL, LINTEL)
      k.box(wide, LINTEL - SILL, 0.02, u, SILL, 0, '#6f9fb0', { shine: 0.9 })
      k.box(0.05, LINTEL - SILL, 0.06, u, SILL, 0, TRIM)
      k.box(wide, 0.05, 0.06, u, SILL + (LINTEL - SILL) * 0.6, 0, TRIM)
      k.box(wide + 0.2, 0.04, THICK + 0.16, u, SILL - 0.03, 0, TRIM)
    }
  })

  if (!full) return

  for (const p of things)
    if (furnitureOf(p.thing.kind).hangs && touches(wall, p.at, p.ahead))
      here(k, p, () => furnish(k, p.thing.kind, COLOURS[p.thing.colour].hex))

  for (const room of plan.rooms) {
    const ahead = facing(room, 0)

    if (open.has(room.unit.id) && hasKitchen(room.kind) && touches(wall, spotIn(room, 2, 1), ahead))
      inRoom(k, room, () => shelf(k, room.kind))
  }
}

function frame(k: Kit, at: number, wide: number, low: number, high: number) {
  for (const s of [-1, 1]) k.box(0.07, high - low, THICK + 0.05, at + s * (wide / 2 - 0.01), low, 0, TRIM)

  k.box(wide + 0.06, 0.08, THICK + 0.05, at, high - 0.05, 0, TRIM)
}

/** A plain lid over the part of a floor nobody may look into. */
export const closed = (k: Kit, { x, z, w, d }: Rect) =>
  k.box(w, TALL - 0.06, d, x + w / 2, 0.01, z + d / 2, CLOSED, { without: 'y' })

/** The part of a floor one home takes up. */
export function partOf({ units, rooms, split, wide, deep }: Plan, unit: string): Rect {
  const room = rooms.find((r) => r.unit.id === unit)!

  if (split === null || units.length < 2) return { x: 0, z: 0, w: wide, d: deep }

  return { x: room.x, z: room.z, w: room.w, d: room.d }
}

/** What a door looks like, hinged on its left. */
export function leaf(k: Kit) {
  k.box(0.92, DOOR_TALL - 0.06, 0.05, -0.47, 0.03, 0, '#c79a68')
  for (const s of [-1, 1]) {
    k.box(0.62, 0.62, 0.012, -0.47, 0.24, s * 0.028, '#b3855a')
    k.box(0.62, 0.78, 0.012, -0.47, 1.06, s * 0.028, '#b3855a')
    k.ball(0.035, -0.84, 1.0, s * 0.06, '#d8a247', { seg: 8, rings: 6, shine: 0.6 })
  }
}
