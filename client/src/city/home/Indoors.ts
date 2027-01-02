import { BUILDINGS, outside, type Building, type IndoorsView, type Point, type Unit } from '@singularity/shared'
import { Vector4, type Mesh, type Scene, type Vector3 } from 'three'
import type { Body } from '../cast.ts'
import type { View } from '../Eye.ts'
import type { Figure } from '../Figures.ts'
import { BULBS, shadow, surface, type Rooms } from '../surface.ts'
import { outsideOf } from '../town/homes.ts'
import { choose, goalsOn, type Goal } from './goals.ts'
import { TALL, levelOf, planOf, within, type Plan } from './plan.ts'
import { Resident } from './Resident.ts'
import { placed, type Placed } from './rooms.ts'
import { Storey, type Use } from './Storey.ts'
import { Tryst } from './Tryst.ts'
import { Ways } from './Ways.ts'

/** How close the view has to be for a building to open, and how far before it shuts again, in metres. */
const OPENS = 36
const SHUTS = 44

/** How far outside a building someone can look and still mean it, in metres. */
const BESIDE = 5

/** How bright a room is with somebody up in it, with somebody up in the next room, and with nobody up at all. */
const LIT = 1
const SPILL = 0.3
const UNLIT = 0.04

/** The most time people at home make up for when pictures come slowly, in seconds. */
const CATCH_UP = 1

/** What can be seen of a home's outside: its walls, and what the sun sees of them. */
export interface Front {
  seen: Mesh
  cast: Mesh
}

/** A building the view is close to. */
export interface Peek {
  building: Building
  /** The floor that's open, or null when none of this handler's characters live here. */
  floor: number | null
}

interface Level {
  plan: Plan
  things: Placed[]
  ways: Ways
  goals: Map<string, Goal[]>
}

/** Takes the roof off the building that's being looked at, and shows who's at home. */
export class Indoors {
  /** Called when another building or floor is open. */
  changed: (peek: Peek | null) => void = () => {}
  private peek: Peek | null = null
  /** The homes where this handler's characters live. */
  private watched: ReadonlySet<string> = new Set()
  private homes: ReadonlyMap<string, IndoorsView> = new Map()
  /** The floor to open first, in the building the handler left open. */
  private left: { building: Building; floor: number } | null = null
  private levels: Level[] = []
  private storey: Storey | null = null
  private made = ''
  /** The shared time in the last picture, in seconds. */
  private last = Infinity
  private readonly residents = new Map<string, Resident>()
  private readonly fresh = new Set<string>()
  /** Couples in each other's arms here, by when they began. */
  private readonly trysts = new Map<number, Tryst>()
  private travelling: ReadonlySet<string> = new Set()
  private readonly cut = { value: 0 }
  private readonly rooms: Rooms = { value: Array.from({ length: BULBS }, () => new Vector4()) }
  private readonly solid = surface({ cut: this.cut })
  private readonly dark = shadow(undefined, this.cut)
  private plain: { front: Front; seen: Mesh['material']; cast: Mesh['material'] } | null = null

  constructor(
    private readonly scene: Scene,
    private readonly shades: Scene,
    private readonly fronts: ReadonlyMap<string, Front>,
  ) {}

  /** The building that's open, and how high its open floor is. */
  get open() {
    return this.storey && { building: this.storey.plan.building, level: levelOf(this.storey.plan.floor) }
  }

  /** Just above the head of someone who's at home on the floor that's open. */
  headOf(id: string) {
    const resident = this.residents.get(id)

    return resident && resident.floor === this.storey?.plan.floor ? resident.head : null
  }

  /** Whether a spot is inside the building that's open. */
  covers(x: number, z: number) {
    return !!this.open && !outside(this.open.building, { x, z })
  }

  /** What the server says about the homes being looked at. */
  fill(homes: readonly IndoorsView[], watched: ReadonlySet<string>, travelling: ReadonlySet<string>) {
    this.homes = new Map(homes.map((h) => [h.id, h]))
    this.watched = watched
    this.travelling = travelling
  }

  /** Opens another floor of the same building. */
  choose(floor: number) {
    this.left = null
    if (this.peek) this.look({ ...this.peek, floor })
  }

  /** Opens a building the way it was left, as soon as this handler is known to have someone there. */
  reopen(id: string, floor: number) {
    const building = BUILDINGS.find((b) => b.id === id)

    if (building?.floors[floor]) this.left = { building, floor }
  }

  /** Opens the floor someone at home is on, if their building is open and this handler may look into their home. */
  seek(id: string, home: string, floor: number) {
    const open = this.peek?.building.floors.some((units) => units.some((u) => u.id === home))
    const on = this.residents.get(id)?.floor ?? floor

    if (open && this.watched.has(home) && this.peek!.floor !== on) this.choose(on)
  }

  /** Opens the building in the middle of the view once it's close enough, and shuts it on the way out. */
  watch({ x, z, far }: View) {
    const at = { x, z }
    const most = this.peek || this.left ? SHUTS : OPENS
    const close = far > most ? [] : BUILDINGS.filter((b) => outside(b, at) < BESIDE).sort((a, b) => outside(a, at) - outside(b, at))
    const building = close[0]
    const now = this.peek?.building

    if (!building) return now && this.look(null)

    const stays = now && outside(now, at) <= outside(building, at) + 0.4

    if (!stays) return this.look({ building, floor: this.floorOf(building) })
    if (this.peek!.floor === null || !this.canOpen(now)) {
      const floor = this.floorOf(now)

      if (floor !== this.peek!.floor) this.look({ building: now, floor })
    }
  }

  /** Moves everyone on and draws them. `clock` is the shared time in seconds. */
  play(seconds: number, clock: number, bodies: Record<Body, Figure>, eye: Vector3, focus: Point) {
    if (!this.peek || this.peek.floor === null) return

    const { floor, building } = this.peek
    const passed = Math.max(seconds, Math.min(CATCH_UP, clock - this.last))

    this.last = clock

    // Waits for the server before taking the roof off.
    if (building.floors[floor]!.some((u) => this.watched.has(u.id) && !this.homes.has(u.id))) return

    this.build()

    const storey = this.storey!
    const units = [...new Map(building.floors.flat().map((u) => [u.id, u])).values()]
    const entries = this.levels.map(({ plan }) => plan.entry)
    const here = new Set<string>()
    const using: Use[] = []

    for (const unit of units) {
      const home = this.homes.get(unit.id)

      if (!home) continue

      const people = home.people.filter((p) => !this.travelling.has(p.id))
      const all = this.levels.flatMap((l) => l.goals.get(unit.id) ?? [])
      const goals = choose(unit.id, people, all, clock)
      const first = !this.fresh.has(unit.id)

      this.fresh.add(unit.id)
      for (const embrace of home.embraces) {
        if (this.trysts.has(embrace.at)) continue

        const from = choose(unit.id, people, all, embrace.at / 1000).get(embrace.who[0])

        this.trysts.set(embrace.at, new Tryst(embrace, from, this.levels))
      }

      for (const tryst of this.trysts.values()) {
        const { home: where, who } = tryst.embrace

        if (where !== unit.id) continue
        if (tryst.isOn(clock)) tryst.goals?.forEach((goal, i) => goals.has(who[i]!) && goals.set(who[i]!, goal))
        if (tryst.cuts(clock)) for (const id of who) if (goals.has(id)) this.residents.get(id)?.jump(goals.get(id)!)
      }

      for (const p of people) {
        const goal = goals.get(p.id)

        if (!goal) continue

        here.add(p.id)

        const known = this.residents.get(p.id)
        const way = unit.model === 'house' ? 0 : goal.floor
        const resident = known ?? new Resident(p, goal, first ? null : { floor: way, at: entries[way]! })

        resident.person = p
        this.residents.set(p.id, resident)
        resident.step(passed, goal, (on, from, to) => this.levels[on]!.ways.between(from, to), entries)
        if (resident.using && resident.floor === floor) using.push({ ...resident.using, unit: unit.id })
      }
    }

    for (const [id, resident] of this.residents)
      if (!here.has(id)) {
        resident.leave()
        this.residents.delete(id)
      }

    for (const [at, tryst] of this.trysts) if (tryst.isOver(clock)) this.trysts.delete(at)
    for (const tryst of this.trysts.values()) tryst.play(clock, this.residents, { bodies, scene: this.scene, corner: storey.corner, floor, eye })

    const shown = [...this.residents.values()].filter((r) => r.floor === floor || (r.leave(), false))

    for (const r of shown) {
      const doll = r.show(bodies, this.rooms, storey.corner)

      if (!doll.root.parent) (this.scene.add(doll.root), this.shades.add(doll.shade))
    }

    storey.step(
      seconds,
      eye,
      focus,
      shown.map((r) => r.at),
      using,
      new Set(shown.flatMap((r) => r.bed ?? [])),
    )
    this.light(seconds, shown)
  }

  dispose() {
    this.shut()
    this.solid.dispose()
    this.dark.dispose()
  }

  private canOpen = (building: Building) => building.floors.some((units) => units.some((u) => this.watched.has(u.id)))

  /** The floor that was left open, or else the lowest one with somewhere this handler may look into. */
  private floorOf(building: Building) {
    if (this.left?.building === building && this.canOpen(building)) return this.left.floor

    const floor = building.floors.findIndex((units) => units.some((u) => this.watched.has(u.id)))

    return floor < 0 ? null : floor
  }

  private look(peek: Peek | null) {
    const same = peek?.building === this.peek?.building

    if (!same) this.shut()
    if (peek?.building !== this.left?.building) this.left = null

    this.peek = peek
    if (peek && peek.floor !== null) this.measure(peek.building)
    else this.shut()

    this.changed(peek)
  }

  /** Takes off everything above a floor. */
  private lift(building: Building, floor: number) {
    const front = this.fronts.get(building.id)

    this.cut.value = levelOf(floor) - 0.05
    if (this.plain || !front) return

    this.plain = { front, seen: front.seen.material, cast: front.cast.material }
    front.seen.material = this.solid
    front.cast.material = this.dark
  }

  /** Works out where everything is on each floor of a building. */
  private measure(building: Building) {
    if (this.levels.length) return

    const { beside } = outsideOf(building)

    this.levels = building.floors.map((_, n) => {
      const plan = planOf(building, n, [beside[0] > n, beside[1] > n])

      return { plan, things: [], ways: new Ways(plan, []), goals: new Map() }
    })
  }

  private shut() {
    if (this.plain) {
      this.plain.front.seen.material = this.plain.seen
      this.plain.front.cast.material = this.plain.cast
      this.plain = null
    }

    for (const r of this.residents.values()) r.leave()
    this.residents.clear()
    this.fresh.clear()
    for (const t of this.trysts.values()) t.leave()
    this.trysts.clear()
    this.levels = []
    this.storey?.dispose()
    this.storey = null
    this.made = ''
  }

  /** Builds the floor that's open, again whenever something in it has moved. */
  private build() {
    const { building, floor } = this.peek!
    const homes = new Map(building.floors.flat().flatMap((u: Unit) => this.homes.get(u.id) ?? []).map((h) => [h.id, h]))
    const key = JSON.stringify([...homes].map(([id, h]) => [id, h.things.map(({ id, colour, spot }) => [id, colour, spot])]))

    if (this.storey?.plan === this.levels[floor!]!.plan && key === this.made) return

    if (key !== this.made)
      for (const level of this.levels) {
        level.things = placed(level.plan, homes)
        level.ways = new Ways(level.plan, level.things)
        level.goals = new Map(level.plan.units.map((u) => [u.id, goalsOn(level.plan, level.things, u)]))
      }

    this.made = key
    this.storey?.dispose()

    const { plan, things } = this.levels[floor!]!

    this.lift(building, floor!)
    this.storey = new Storey(plan, things, homes, this.rooms)
    this.scene.add(this.storey.root)
    this.shades.add(this.storey.shade)
  }

  /** Turns the lights on where somebody's up, and off where everyone's asleep or out. */
  private light(seconds: number, shown: readonly Resident[]) {
    const { plan, corner } = this.storey!
    const up = shown.filter((r) => !r.person.asleep)
    const share = seconds ? 1 - Math.exp(-seconds * 3) : 1
    const landing = { x: plan.entry.x, z: plan.entry.z, lit: up.length ? SPILL : UNLIT }
    const rooms = plan.rooms.map((room) => {
      const near = up.filter((r) => this.homes.get(room.unit.id)?.people.includes(r.person))

      return {
        x: room.x + room.w / 2,
        z: room.z + room.d / 2,
        lit: near.some((r) => within(room, r.at)) ? LIT : near.length ? SPILL : UNLIT,
      }
    })

    for (const [i, bulb] of this.rooms.value.entries()) {
      const { x, z, lit } = [...rooms, landing][i] ?? { x: 0, z: 0, lit: 0 }

      bulb.set(corner.x + x, corner.y + TALL - 0.35, corner.z + z, bulb.w + (lit - bulb.w) * share)
    }
  }
}
