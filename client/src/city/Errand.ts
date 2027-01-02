import {
  DOORS,
  Streets,
  Walk,
  gap,
  parksAs,
  vehicleOf,
  type Bay,
  type PersonGlance,
  type Point,
  type Trip,
} from '@singularity/shared'
import type { Dressed } from './cast.ts'
import { dressed } from './dress.ts'
import { Boarding, Hailing, Mover, Parked, type Stage } from './movers.ts'
import { BEAT, SPEEDS, ahead, speedOf, tramAhead, type Beat } from './Street.ts'

/** The longest anyone takes to cross the city, in seconds. */
const LONGEST = 60

/** How fast people walk when there's no hurry. */
const STROLL = 1.9

/** How far someone at the edge of the road looks for cars, and how wide a road is from its middle, in metres. */
const LOOK_OUT = 13
const HALF_ROAD = 3.8
const ROADS = { across: 48, deep: 36 }

interface Leg {
  seconds: number
  make: (hurry: number) => Stage
  /** What happens once it's over. */
  then?: () => unknown
}

/** Where vehicles are left, by who left them. */
export interface Kerbside {
  get(key: string): Parked | undefined
  put(key: string, parked: Parked): void
  /** Takes a vehicle away because somebody's driving it now. */
  drive(key: string): void
}

/** How far something is from the nearest of a row of lines this far apart. */
const offLine = (from: number, apart: number) => Math.abs(from - Math.round(from / apart) * apart)

const isOnRoad = ({ x, z }: Point) =>
  z < 2 + HALF_ROAD && (offLine(z - 2, ROADS.deep) < HALF_ROAD || offLine(x - ROADS.across / 2, ROADS.across) < HALF_ROAD)

/** Someone's way from one place to another, one part at a time. */
export class Errand {
  now: Stage
  /** Taxis on their way to or from them. */
  readonly taxis: Mover[] = []
  /** Nothing but walking, so it can change direction at any moment. */
  readonly walking: boolean
  arrived = false
  private readonly legs: Leg[]
  /** How many times faster than usual they go, so it doesn't take all day. */
  private readonly hurry: number
  private readonly who: Dressed
  private readonly rider: Dressed

  constructor(
    readonly trip: Trip,
    private readonly p: PersonGlance,
    readonly babies: PersonGlance[],
    private readonly streets: Streets,
    private readonly kerbside: Kerbside,
    from: Point = DOORS[trip.from],
  ) {
    this.rider = dressed(p)
    this.who = babies[0] ? holding(this.rider, babies[0]) : this.rider
    this.walking = !trip.riding
    this.legs = trip.riding
      ? this.riding(vehicleOf(trip.riding), trip.start!, trip.end!)
      : [this.onFoot(streets.between(from, DOORS[trip.to]))]
    this.hurry = Math.max(1, this.legs.reduce((sum, leg) => sum + leg.seconds, 0) / LONGEST)
    this.now = this.legs[0]!.make(this.hurry)
  }

  get over() {
    return this.arrived && !this.taxis.length
  }

  step(beat: Beat) {
    for (const taxi of this.taxis) this.advance(taxi, beat)
    for (const taxi of this.taxis.filter((t) => t.done)) this.taxis.splice(this.taxis.indexOf(taxi), 1)
    if (this.arrived) return

    if (this.now instanceof Mover) this.advance(this.now, beat)
    else this.now.beat(BEAT)

    if (!this.now.done) return

    this.legs.shift()!.then?.()

    const next = this.legs[0]

    if (next) this.now = next.make(this.hurry)
    else this.arrived = true
  }

  private advance(mover: Mover, beat: Beat) {
    mover.carryOn(!mover.afloat && this.blocked(mover, beat), BEAT)
  }

  /** Whether the tram or anyone on the street is in the way. */
  private blocked(mover: Mover, { tram, others }: Beat) {
    const { lane, heading, vehicle } = mover

    if (tramAhead({ at: lane, heading }, tram, vehicle ? 5 : 2.5)) return true
    if (!vehicle) return this.atKerb(lane, heading) && others.some((o) => o.driven && comes(o, lane))

    const long = /bicycle|scooter/.test(vehicle) ? 3.5 : 6

    return others.some((o) => {
      const { front, aside, dx, dz } = ahead(lane, heading, o.at)
      const coming = o.driven && dx * o.heading.x < 3

      if (mover.leaving && coming && Math.hypot(dx, dz) < 10 && Math.abs(dz) < 4) return true

      return front > 0.2 && front < (o.driven ? long + 1.5 : long) && aside < 1.5
    })
  }

  private atKerb(at: Point, heading: Point) {
    return !isOnRoad(at) && isOnRoad({ x: at.x + heading.x * 1.2, z: at.z + heading.z * 1.2 })
  }

  /** Walking to a vehicle, getting in, riding, parking, getting out and walking on. */
  private riding(vehicle: string, from: Bay, to: Bay): Leg[] {
    const { streets, trip, kerbside, rider } = this
    const { passenger } = trip
    const key = `${this.p.id} ${passenger ? 'taxi' : parksAs(vehicle)}`
    const start = passenger ? this.called(from, vehicle) : this.fetched(key, from, vehicle)
    const way = parksAs(vehicle) === 'boat' ? streets.sail(from, to) : streets.ride(from, to)
    const speed = speedOf(trip.riding!)
    const parked = new Parked({ ...to, heading: ending(way) }, vehicle, false)
    const legs: Leg[] = []

    start.owner = parked.owner = rider

    if (trip.from !== 'sea') {
      legs.push(this.onFoot(this.toward(DOORS[trip.from], start), { vanishes: false }))
      if (passenger) legs.push(this.waitingFor(key, start))

      legs.push({ seconds: 2, make: () => new Boarding(rider, start, false) })
    }

    legs.push({
      seconds: new Walk(way).length / speed,
      make: (hurry) => {
        kerbside.drive(key)

        return this.onRoad(way, speed * hurry, rider, vehicle)
      },
      then: () => kerbside.put(key, parked),
    })

    if (trip.to === 'sea') {
      parked.who = rider

      return legs
    }

    legs.push({
      seconds: 2,
      make: () => new Boarding(rider, parked, true),
      then: () => passenger && this.driveOff(key, parked),
    })
    legs.push(this.onFoot(this.toward(DOORS[trip.to], parked).reverse(), { appears: false }))

    return legs
  }

  /** From a door to where someone gets into something. */
  private toward(door: Point, { beside: { at, round } }: Parked): Point[] {
    return [...this.streets.between(door, round[0] ?? at), ...round.slice(1), ...(round.length ? [at] : [])]
  }

  private onFoot(way: Point[], { appears = true, vanishes = true } = {}): Leg {
    const walk = new Walk(way)

    return {
      seconds: walk.length / STROLL,
      make: (hurry) => {
        const speed = STROLL * hurry
        const mover = new Mover(walk, speed, this.who, this.babies.length ? 'carry' : speed > 3 ? 'run' : 'walk')

        return Object.assign(mover, { appears, vanishes })
      },
    }
  }

  private onRoad(way: Point[], speed: number, who: Dressed | null, vehicle: string) {
    const act = vehicle.startsWith('bicycle') ? 'ride' : vehicle.startsWith('scooter') ? 'scoot' : 'sit'

    return Object.assign(new Mover(new Walk(way), speed, who, act, vehicle), {
      appears: false,
      vanishes: false,
      parks: true,
    })
  }

  /** A taxi that will stop outside. */
  private called(bay: Bay, vehicle: string) {
    return new Parked({ ...bay, heading: ending(this.streets.arrive(bay)) }, vehicle, false)
  }

  private waitingFor(key: string, start: Parked): Leg {
    return {
      seconds: 10,
      make: () => {
        const taxi = this.onRoad(this.streets.arrive(start.bay), SPEEDS.taxi * 1.4, null, start.vehicle)

        this.taxis.push(taxi)

        return new Hailing(this.who, start.beside.round[0]!, taxi)
      },
      then: () => this.kerbside.put(key, start),
    }
  }

  private driveOff(key: string, { bay, vehicle }: Parked) {
    this.kerbside.drive(key)
    this.taxis.push(this.onRoad(this.streets.leave(bay), SPEEDS.taxi, null, vehicle))
  }

  /** Whatever they parked last time, or the same thing in the spot they're meant to have left it. */
  private fetched(key: string, bay: Bay, vehicle: string) {
    const known = this.kerbside.get(key)

    if (known?.vehicle === vehicle && gap(known.at, bay) < 0.5) return known

    const parked = new Parked(bay, vehicle, true)

    this.kerbside.put(key, parked)

    return parked
  }
}

/** Whether something driving along is about to pass this spot. */
function comes({ at, heading }: { at: Point; heading: Point }, spot: Point) {
  const { front, aside } = ahead(at, heading, spot)

  return front > -1 && front < LOOK_OUT && aside < 5
}

/** Which way something points when it gets to the end of its route. */
function ending(way: readonly Point[]): Point {
  const [a, b] = [way.at(-2)!, way.at(-1)!]

  return { x: Math.sign(b.x - a.x) || 1, z: 0 }
}

const holding = (who: Dressed, baby: PersonGlance): Dressed => ({
  ...who,
  layers: [
    ...who.layers,
    { name: 'bundle', colour: dressed(baby).layers.find((l) => l.name === 'romper')!.colour },
    { name: `bundle-${baby.look.skin}` },
  ],
})
