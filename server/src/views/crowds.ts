import {
  CLOSENESS,
  DOORS,
  partsAt,
  gap,
  isOutdoors,
  type Bustle,
  type CrowdView,
  type Embrace,
  type Gaze,
  type PlaceId,
  type Trip,
  type Whereabouts,
} from '@singularity/shared'
import { Couples } from './couples.ts'
import { Kerbs } from './kerbs.ts'
import type { Person } from '../models/game/world.ts'

/** The most people sent at once for each reason. */
const MOST = { yours: 60, matter: 24, busy: 8, moving: 40, outdoors: 24, couples: 12, indoors: 9, street: 160, glimpsed: 6, afar: 60 }

/**
 * How long a trip is told to whoever looks, how far back the trips just before it are told too, and how long the streets
 * are remembered, in milliseconds.
 */
const ON_THE_WAY = 90_000
const EARLIER = 240_000
const BUSTLE = 1_200_000

/** After this long without looking, whoever has moved is already there. */
const AWAY = 5_000

/** Someone this close to one of the handler's own, or this far out with them, matters to them. */
const STRONG = 20

interface Move {
  from: Whereabouts
  to: Whereabouts
  at: number
  /** How it's shown, once somebody has looked. */
  trip: Trip | null
}

const whereabouts = (p: Person): Whereabouts => ({ place: p.place, riding: p.riding ?? null })

/** Gives everyone who's out somewhere a spot of their own, and keeps it until they leave. */
class Spots {
  private readonly places = new Map<PlaceId, { who: (string | null)[]; low: number }>()
  private readonly of = new Map<string, { place: PlaceId; n: number }>()

  numberOf = (id: string) => this.of.get(id)?.n ?? null

  /** Whoever's on the first spots of a place. */
  first(place: PlaceId, most: number) {
    const first: string[] = []

    for (const id of this.places.get(place)?.who ?? []) {
      if (first.length === most) break
      if (id) first.push(id)
    }

    return first
  }

  stand(id: string, place: PlaceId | null) {
    const now = this.of.get(id)

    if (now?.place === place || (!now && !place)) return
    if (now) this.leave(id, now)
    if (!place) return

    const spots = this.places.get(place) ?? { who: [], low: 0 }
    const n = spots.low

    this.places.set(place, spots)
    spots.who[n] = id
    this.of.set(id, { place, n })
    while (spots.who[spots.low]) spots.low++
  }

  private leave(id: string, { place, n }: { place: PlaceId; n: number }) {
    const spots = this.places.get(place)!

    spots.who[n] = null
    spots.low = Math.min(spots.low, n)
    this.of.delete(id)
  }
}

/** Remembers where everyone was, to tell who's on their way somewhere. */
export class Crowds {
  private readonly places = new Map<string, Whereabouts>()
  private readonly moves = new Map<string, Move[]>()
  private readonly spots = new Spots()
  private readonly kerbs = new Kerbs()
  private readonly couples = new Couples()
  private readonly clock: () => number
  private bustle: Bustle[] = []
  private looked = 0

  constructor(clock = Date.now) {
    this.clock = clock
  }

  /** `share` is how full the streets are, and `isBaby` tells who can't stand on their own. */
  now(people: Record<string, Person>, share = 1, isBaby: (p: Person) => boolean = () => false) {
    const at = this.clock()
    const away = at - this.looked > AWAY

    this.looked = at
    this.couples.now(Object.values(people), at, away, this.spots.numberOf, (id) => this.moves.get(id)?.at(-1)!.at ?? -Infinity)

    for (const p of Object.values(people)) {
      const from = this.places.get(p.id)

      if (from && from.place !== p.place && p.alive && !away && !this.couples.cutsTo(p, at))
        this.moves.set(p.id, [
          ...(this.moves.get(p.id) ?? []),
          { from, to: whereabouts(p), at: Math.max(at, this.couples.busyUntil(p.id)), trip: null },
        ])
      if (from?.place !== p.place || from.riding !== (p.riding ?? null)) this.places.set(p.id, whereabouts(p))

      const out = p.alive && p.doing.what !== 'sleep' && isOutdoors(p.place) && !isBaby(p)

      this.spots.stand(p.id, out ? p.place : null)
    }

    for (const [id, moves] of this.moves) {
      const rested = moves.findLastIndex((m, i) => i > 0 && m.at - moves[i - 1]!.at > ON_THE_WAY)
      const late = moves.slice(Math.max(0, rested)).filter((m) => at - m.at <= EARLIER)

      if (at - moves.at(-1)!.at <= ON_THE_WAY) this.moves.set(id, late)
      else this.moves.delete(id)
    }

    if (this.bustle.at(-1)?.share !== share) this.bustle = [...this.bustle, { since: at, share }]
    while (this.bustle[1] && this.bustle[1].since < at - BUSTLE) this.bustle.shift()

    return new Crowd(people, { moves: this.moves, spots: this.spots, kerbs: this.kerbs, bustle: this.bustle, embraces: this.couples.embraces }, at)
  }

  /** Who someone's making out with right now, by id, or null. */
  embracedBy(id: string) {
    return this.couples.partnerOf(id, this.clock())
  }

  /** The couples making out in a home. */
  embracesIn(home: string) {
    return this.couples.embraces.filter((e) => e.home === home)
  }
}

interface Memory {
  moves: ReadonlyMap<string, Move[]>
  spots: Spots
  kerbs: Kerbs
  bustle: Bustle[]
  embraces: readonly Embrace[]
}

/** Where everyone is at one moment, and who can be seen from where. */
export class Crowd {
  readonly living: number
  private readonly people: Record<string, Person>
  private readonly memory: Memory
  private readonly at: number
  private readonly here = new Map<PlaceId, Person[]>()
  private readonly watched = new Map<string, Person[]>()

  constructor(people: Record<string, Person>, memory: Memory, at: number) {
    this.people = people
    this.memory = memory
    this.at = at

    let living = 0

    for (const p of Object.values(people)) {
      if (p.handler) this.add(this.watched, p.handler, p)
      if (!p.alive) continue

      living++
      this.add(this.here, p.place, p)
    }

    this.living = living
  }

  /**
   * Who a handler sees from where they're looking. `always` are shown wherever they are, and `busy` have something
   * going on. Everybody looking from the same spot sees the same people, and the ones who matter to them as well.
   */
  from(
    look: Gaze,
    handler: string,
    always: (string | null)[],
    busy: string[],
  ): Omit<CrowdView, 'people' | 'homes'> & { people: Person[] } {
    const yours = (this.watched.get(handler) ?? [])
      .toSorted((a, b) => Number(b.alive) - Number(a.alive))
      .slice(0, MOST.yours)
    const near = new Set([...this.here.keys()].filter((place) => gap(DOORS[place], look) < look.far * 1.1 + 20))
    const isNear = (p: Person) => p.alive && (near.has(p.place) || this.leaving(p, near))
    const named = new Set<Person>([...yours, ...this.find(always)])

    if (look.far <= CLOSENESS.neighbourhood)
      for (const [people, most] of [
        [this.closeTo(yours), MOST.matter],
        [this.find(busy), MOST.busy],
      ] as const)
        people
          .filter((p) => isNear(p) && !named.has(p))
          .slice(0, most)
          .forEach((p) => named.add(p))

    const seen = new Set([...named, ...this.about(near, look)])
    const embraces = this.memory.embraces
      .filter((e) => !e.home && (near.has(e.place) || this.find(e.who).some((p) => seen.has(p))))
      .slice(0, MOST.couples)

    for (const p of embraces.flatMap((e) => this.find(e.who))) seen.add(p)

    return {
      at: this.at,
      people: [...seen],
      named: [...named].map((p) => p.id),
      rest: this.rest(seen),
      bustle: this.memory.bustle,
      embraces,
      ...this.movements(seen, embraces),
    }
  }

  /** The homes where these handlers' characters live. */
  homesOf(handlers: Iterable<string>) {
    const homes = new Set<string>()

    for (const handler of handlers)
      for (const p of this.watched.get(handler) ?? []) if (p.alive && p.address) homes.add(p.address)

    return [...homes].sort()
  }

  /** Whoever can be seen outdoors or has a handler, nearest places first, until there are too many to show. */
  private about(near: ReadonlySet<PlaceId>, look: Gaze) {
    const close = look.far <= CLOSENESS.street
    const all = new Set<Person>()
    const places = [...near].sort((a, b) => gap(DOORS[a], look) - gap(DOORS[b], look))

    for (const id of this.memory.moves.keys()) {
      if (all.size >= MOST.moving) break

      const p = this.people[id]

      if (p?.alive && (near.has(p.place) || this.leaving(p, near))) all.add(p)
    }

    for (const place of places) {
      const here = isOutdoors(place)
        ? this.find(this.memory.spots.first(place, close ? MOST.outdoors : MOST.glimpsed))
        : close
          ? this.here.get(place)!.filter((p) => p.handler).slice(0, MOST.indoors)
          : []

      for (const p of here) {
        if (all.size >= (close ? MOST.street : MOST.afar)) return all

        all.add(p)
      }
    }

    return all
  }

  private leaving(p: Person, near: ReadonlySet<PlaceId>) {
    return !!this.memory.moves.get(p.id)?.some((m) => near.has(m.from.place))
  }

  /** How these people got where they are, what they've parked and where they stand. */
  private movements(seen: ReadonlySet<Person>, embraces: readonly Embrace[]): Pick<CrowdView, 'trips' | 'kerbs' | 'spots'> {
    const { moves, kerbs, spots } = this.memory
    const all: Pick<CrowdView, 'trips' | 'kerbs' | 'spots'> = { trips: {}, kerbs: {}, spots: {} }

    for (const p of seen) {
      if (!p.alive) continue

      const drives = p.job === 'taxi'
      const trips = moves.get(p.id)?.map((m) => (m.trip ??= kerbs.plan(p.id, drives, m.from, m.to, m.at)))
      const parked = kerbs.parked(p.id, drives, whereabouts(p), this.at)
      const spot = spots.numberOf(p.id)

      if (trips) all.trips[p.id] = trips
      if (parked.length) all.kerbs[p.id] = parked
      if (spot !== null) all.spots[p.id] = spot
    }

    for (const e of embraces.filter((e) => partsAt(e) > this.at)) e.who.forEach((id, i) => (all.spots[id] = e.spots![i]!))

    return all
  }

  /** Family, partners, friends and rivals, with the strongest feelings first. */
  private closeTo(yours: Person[]) {
    const bonds = yours
      .filter((p) => p.alive)
      .flatMap((p) => Object.values(p.relationships))
      .filter((r) => r.label !== 'neighbour' || Math.abs(r.closeness) >= STRONG)
      .sort((a, b) => Math.abs(b.closeness) - Math.abs(a.closeness))

    return this.find(bonds.map((r) => r.id))
  }

  private find(ids: (string | null)[]) {
    return [...new Set(ids)].flatMap((id) => (id && Object.hasOwn(this.people, id) ? this.people[id]! : []))
  }

  private rest(seen: ReadonlySet<Person>) {
    const rest: CrowdView['rest'] = {}

    for (const [place, here] of this.here) rest[place] = here.length
    for (const p of seen) if (p.alive) rest[p.place]!--
    for (const place of this.here.keys()) if (!rest[place]) delete rest[place]

    return rest
  }

  private add<K>(to: Map<K, Person[]>, key: K, p: Person) {
    const all = to.get(key)

    if (all) all.push(p)
    else to.set(key, [p])
  }
}
