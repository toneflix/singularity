import {
  DOORS,
  Streets,
  gap,
  parksAs,
  rideBetween,
  vehicleOf,
  type Bay,
  type Kerbed,
  type Parks,
  type PlaceId,
  type Trip,
  type Whereabouts,
} from '@singularity/shared'

/** How long something stays where it is once its owner has gone on without it, and how long a taxi waits, in milliseconds. */
const LEFT = 600_000
const TAXI = 70_000

/** Further than this many metres, nobody walks back for what they parked. */
const TOO_FAR = 90

interface Kept extends Kerbed {
  place: PlaceId
  /** When it's taken away. */
  until: number
}

/** Knows where everyone's vehicle is parked, so it stands in the same spot on every screen. */
export class Kerbs {
  private readonly streets = new Streets()
  private readonly kept = new Map<string, Map<Parks, Kept>>()
  private readonly taxis: { bay: Bay; until: number }[] = []

  /** Works out where someone gets in and out on their way, and leaves their vehicle where they stop. */
  plan(id: string, drivesTaxi: boolean, from: Whereabouts, to: Whereabouts, at: number): Trip {
    const riding = rideBetween(from, to)
    const mine = this.of(id)
    const trip = { at, from: from.place, to: to.place, riding }

    if (!riding) {
      for (const kept of mine.values()) kept.until = Math.min(kept.until, at + LEFT)

      return { ...trip, passenger: false, start: null, end: null }
    }

    const vehicle = vehicleOf(riding)
    const parks = parksAs(vehicle)
    const passenger = riding.model === 'taxi' && !drivesTaxi
    const before = passenger ? undefined : mine.get(parks)
    const near = before && (from.place === 'sea' || gap(before.bay, DOORS[from.place]) < TOO_FAR)
    const start = before?.vehicle === vehicle && near ? before.bay : this.free(from.place, parks, at)

    if (!passenger) mine.delete(parks)
    for (const kept of mine.values()) kept.until = Math.min(kept.until, at + LEFT)

    const end = this.free(to.place, parks, at, start)

    if (passenger) this.taxis.push({ bay: start, until: at + TAXI }, { bay: end, until: at + TAXI })
    else mine.set(parks, { vehicle, parks, bay: end, place: to.place, until: Infinity })

    return { ...trip, passenger, start, end }
  }

  /** Everything of theirs that's parked somewhere, after making sure that what they came in is at the kerb. */
  parked(id: string, drivesTaxi: boolean, now: Whereabouts, at: number): Kerbed[] {
    const riding = rideBetween(now, now)
    const mine = this.of(id)

    if (riding && (riding.model !== 'taxi' || drivesTaxi)) {
      const vehicle = vehicleOf(riding)
      const parks = parksAs(vehicle)
      const kept = mine.get(parks)

      if (kept?.vehicle !== vehicle || kept.place !== now.place)
        mine.set(parks, { vehicle, parks, bay: this.free(now.place, parks, at), place: now.place, until: Infinity })
    }

    for (const [parks, { until }] of mine) if (until <= at) mine.delete(parks)
    if (!mine.size) this.kept.delete(id)

    return [...mine.values()].map(({ vehicle, parks, bay }) => ({ vehicle, parks, bay }))
  }

  private of(id: string) {
    const known = this.kept.get(id)

    if (known) return known

    const mine = new Map<Parks, Kept>()

    this.kept.set(id, mine)

    return mine
  }

  private free(place: PlaceId, parks: Parks, at: number, also?: Bay) {
    const taken = [...this.kept.values()].flatMap((all) => [...all.values()].filter((k) => k.until > at).map((k) => k.bay))

    while (this.taxis[0] && this.taxis[0].until <= at) this.taxis.shift()

    return this.streets.bay(place, parks, [...taken, ...this.taxis.map((t) => t.bay), ...(also ? [also] : [])])
  }
}
