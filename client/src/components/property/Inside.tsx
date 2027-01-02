import {
  COLOURS,
  ROOMS,
  SHELLS,
  SQUARE,
  areaOf,
  furnitureOf,
  isNight,
  thingName,
  type FurnitureId,
  type PersonDetail,
  type RoomKind,
  type Spot,
  type ThingView,
} from '@singularity/shared'
import { useState, type CSSProperties } from 'react'
import { Face } from '../ui/bits.tsx'
import { capital } from '../../lib/words.ts'
import { Icon } from '../ui/icons.tsx'
import { SPRITES } from './sprites.ts'
import { wallOf } from './wallpaper.ts'

/** Half the width of a floor square in the pictures, which is also its whole height. */
const STEP = SQUARE * 150 * Math.SQRT1_2

type Placed = Pick<ThingView, 'id' | 'kind' | 'colour'> & { spot: Spot }

const percent = (n: number, of: number) => `${(n / of) * 100}%`

/** The order to draw things in, so whatever's nearer covers what's behind it. */
export function farthestFirst<T extends Placed>(things: T[]) {
  const layer = ({ kind }: Placed) => (furnitureOf(kind).flat ? 0 : furnitureOf(kind).hangs ? 1 : 2)
  const behind = (a: Placed, b: Placed) => {
    const [p, q] = [areaOf(a.kind, a.spot), areaOf(b.kind, b.spot)]

    return layer(a) !== layer(b) ? layer(a) < layer(b) : p.x + p.w <= q.x || p.y + p.d <= q.y
  }

  const left = [...things]
  const sorted: T[] = []

  while (left.length) {
    const next = left.findIndex((a) => left.every((b) => a === b || behind(a, b) || !behind(b, a)))

    sorted.push(...left.splice(Math.max(0, next), 1))
  }

  return sorted
}

export function Sprite({
  src,
  colour,
  chosen = false,
  style,
}: {
  src: string
  colour: string
  chosen?: boolean
  style?: CSSProperties
}) {
  return (
    <i className={chosen ? 'sprite chosen' : 'sprite'} style={style}>
      <img src={`/art/home/${src}.webp`} alt="" draggable={false} />
      <i style={{ '--art': `url(/art/home/${src}-tint.webp)`, backgroundColor: colour } as CSSProperties} />
    </i>
  )
}

/** Turns places on a room's floor into places on its picture. */
export function plan(kind: RoomKind) {
  const [width, height, left, top] = SPRITES[`room-${kind}`]
  const at = (x: number, y: number) => ({ x: left + (x - y) * STEP, y: top + ((x + y) * STEP) / 2 })
  const box = ({ kind, spot }: { kind: FurnitureId; spot: Spot }) => {
    const { x, y, w, d } = areaOf(kind, spot)
    const middle = at(x + w / 2, y + d / 2)
    const [sw, sh, sx, sy] = SPRITES[kind]
    const style = {
      left: percent(middle.x - sx, width),
      top: percent(middle.y - sy, height),
      width: percent(sw, width),
      height: percent(sh, height),
    }

    const reach = ((w + d) / 2) * STEP
    const rise = sy - reach / 2 - 9
    const corner = (px: number, py: number) => `${percent(sx + px, sw)} ${percent(sy + py, sh)}`
    const east = ((w - d) / 2) * STEP
    const outline = [
      corner(east * -1, -reach / 2 - rise),
      corner(reach, east / 2 - rise),
      corner(reach, east / 2),
      corner(east, reach / 2),
      corner(-reach, -east / 2),
      corner(-reach, -east / 2 - rise),
    ]

    return { style, middle, rise, clipPath: `polygon(${outline.join()})` }
  }

  return { width, height, at, box }
}

/** Where in the room to show the people who are in: on a bed if they're asleep, or on something to sit on. */
function seats(people: PersonDetail['living']['inside'], things: Placed[]) {
  const free = [...things]

  return people.map((who) => {
    const use = who.asleep ? 'sleep' : 'sit'
    const i = free.findIndex((t) => furnitureOf(t.kind).uses.includes(use) && t.kind !== 'table')
    const [seat] = i < 0 ? [] : furnitureOf(free[i]!.kind).sleeps === 2 ? [free[i]!] : free.splice(i, 1)

    return { who, seat }
  })
}

/** A look inside someone's home, one room at a time. */
export function Inside({ p, now }: { p: PersonDetail; now: number }) {
  const { home, inside } = p.living
  const placed = p.belongings.filter((t): t is ThingView & { spot: Spot } => !!t.spot)
  const packed = p.belongings.filter((t) => !t.spot)
  const [room, setRoom] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)

  if (!home) return packed.length ? <Packed things={packed} name={p.name} /> : null

  const rooms = ROOMS[home.model]
  const shown = Math.min(room, rooms.length - 1)
  const { kind } = rooms[shown]!
  const { width, height, at, box } = plan(kind)
  const here = farthestFirst(placed.filter((t) => t.spot.room === shown))
  const thing = here.find((t) => t.id === chosen)
  const lamps = isNight(now) ? here.filter((t) => t.kind === 'lamp') : []
  const people = seats(inside, placed).filter(({ seat }) => (seat?.spot.room ?? 0) === shown)

  return (
    <div className="card inside">
      <h3>Inside {home.name}</h3>
      {rooms.length > 1 && (
        <div className="rooms" role="tablist">
          {rooms.map((r, i) => (
            <button key={r.name} type="button" role="tab" aria-selected={i === shown} onClick={() => setRoom(i)}>
              {capital(r.name)}
            </button>
          ))}
        </div>
      )}
      <div className={`room ${isNight(now) ? 'night' : ''}`} style={{ aspectRatio: `${width} / ${height}` }}>
        <div className={isNight(now) ? 'lights-out' : undefined}>
          <Sprite src={`room-${kind}`} colour={wallOf(home.id, shown)} style={{ inset: 0 }} />
          {here.map((t) => (
            <Sprite
              key={t.id}
              src={`${t.kind}-${t.spot.turn}`}
              colour={COLOURS[t.colour].hex}
              chosen={t === thing}
              style={box(t).style}
            />
          ))}
        </div>
        {lamps.map((t) => {
          const { middle, rise } = box(t)

          return (
            <i
              key={t.id}
              className="glow"
              style={{ left: percent(middle.x, width), top: percent(middle.y - rise * 0.8, height) }}
            />
          )
        })}
        {here.map((t) => {
          const { style, clipPath } = box(t)

          return (
            <button
              key={t.id}
              type="button"
              className="thing"
              aria-label={capital(thingName(t))}
              aria-pressed={t === thing}
              style={{ ...style, clipPath }}
              onClick={() => setChosen(t === thing ? null : t.id)}
            />
          )
        })}
        {people.map(({ who, seat }, i) => {
          const spot = seat ? box(seat) : { middle: at(SHELLS[kind].w / 2 + i, SHELLS[kind].d / 2), rise: 0 }

          return (
            <span
              key={who.id}
              className="in"
              style={{
                left: percent(spot.middle.x + (i % 2 ? 40 : 0), width),
                top: percent(spot.middle.y - spot.rise * 0.6, height),
              }}
            >
              <Face id={who.id} name={who.name} size={38} />
            </span>
          )
        })}
        {thing && (
          <span
            className="tag"
            style={{
              left: percent(Math.min(width - 285, Math.max(285, box(thing).middle.x)), width),
              top: percent(Math.max(90, box(thing).middle.y - box(thing).rise), height),
            }}
          >
            <b>{capital(thingName(thing))}</b>
            {thing.owner}’s{thing.from ? `, from ${thing.from}` : ''}
          </span>
        )}
      </div>
      <p className="dim">{here.length ? 'Tap anything to see whose it is.' : 'Nothing here yet.'}</p>
      {packed.length > 0 && <Packed things={packed} name={p.name} />}
    </div>
  )
}

/** What's in boxes, because there's no room for it or no home to put it in. */
function Packed({ things, name }: { things: ThingView[]; name: string }) {
  return (
    <div className="packed">
      <Icon name="wallet" size={20} />
      <p>
        <strong>{name} has this packed away</strong>
        {capital(new Intl.ListFormat('en-GB').format(things.map(thingName)))}
      </p>
    </div>
  )
}
