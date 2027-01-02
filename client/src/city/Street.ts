import {
  Streets,
  TRACK,
  Walk,
  makeOf,
  seeded,
  tramAt,
  vehicleModel,
  type Bustle,
  type Point,
  type Riding,
} from '@singularity/shared'
import { stranger } from './dress.ts'
import { Mover } from './movers.ts'

/** How long one beat of the city lasts, in seconds. */
export const BEAT = 0.1

/** Passers-by and traffic come in rounds this long, in seconds. Nobody is out for longer than one. */
export const ROUND = 200
const LONGEST = 190

/** How long everyone's places are remembered, in beats. */
const MEMORY = 2500

/** How many set off in a round when the streets are full. */
const WALKERS = 74
const DRIVERS = 30

export const SPEEDS: Record<Riding['model'], number> = {
  bicycle: 5,
  scooter: 7.5,
  runabout: 9,
  tourer: 10,
  taxi: 9,
  motorboat: 4,
  sailboat: 2.4,
}

/** How fast one goes in the street. Faster makes go faster here too. */
export const speedOf = (riding: Riding) =>
  (SPEEDS[riding.model] * makeOf(riding).speed) / vehicleModel(riding.model).makes[0]!.speed

const TRAFFIC = [
  'runabout-red',
  'runabout-blue',
  'runabout-teal',
  'tourer-cream',
  'tourer-blue',
  'taxi-yellow',
  'taxi-yellow',
  'bicycle-teal',
  'bicycle-red',
  'scooter-teal',
]

/** Somebody or something on the street that others have to look out for. */
export interface Obstacle {
  at: Point
  heading: Point
  driven: boolean
}

/** What the streets were like at one beat. */
export interface Beat {
  tram: number
  others: readonly Obstacle[]
}

interface Passing {
  mover: Mover
  round: number
}

/** Children only ride bicycles they fit, so whoever's in traffic is grown up. */
export function rider(random: () => number) {
  let who = stranger(random)

  while (who.body === 'child') who = stranger(random)

  return who
}

/** Whether the tram is about to pass in front of something heading this way. */
export function tramAhead({ at, heading }: { at: Point; heading: Point }, tram: number, reach: number) {
  const next = at.z + heading.z * reach

  return Math.abs(at.z - TRACK.z) > 2 && (at.z - TRACK.z) * (next - TRACK.z) < 0 && Math.abs(at.x - tram) < 17
}

/** How far ahead of something another is, and how far to one side. */
export const ahead = (at: Point, heading: Point, other: Point) => {
  const [dx, dz] = [other.x - at.x, other.z - at.z]

  return { front: dx * heading.x + dz * heading.z, aside: Math.abs(dx * heading.z - dz * heading.x), dx, dz }
}

/**
 * Passers-by and traffic. Who they are, when they set off and where they go is worked out from the time alone, so they're
 * the same on every screen. Every other round keeps out of the way of the rounds around it, so nobody has to know what
 * happened more than two rounds ago.
 */
export class Street {
  private out: Passing[] = []
  private readonly past: Beat[] = []
  private readonly streets: Streets

  constructor(streets: Streets) {
    this.streets = streets
  }

  get movers() {
    return this.out.map((p) => p.mover)
  }

  /** The first beat to start from, to know what the streets are like at this one. */
  static from = (beat: number) => (Math.floor((beat * BEAT) / ROUND) - 2) * (ROUND / BEAT)

  /** What it was like at an earlier beat, if that's not too long ago. */
  at(beat: number): Beat {
    const known = this.past[beat % MEMORY]

    return known ?? { tram: tramAt(beat * BEAT), others: [] }
  }

  step(beat: number, bustle: readonly Bustle[]) {
    const round = Math.floor((beat * BEAT) / ROUND)
    const tram = tramAt(beat * BEAT)

    this.out = this.out.filter((p) => !p.mover.done && round < p.round + 2)
    for (const [kind, slots] of [WALKERS, DRIVERS].entries())
      for (let slot = 0; slot < slots; slot++)
        if (round * (ROUND / BEAT) + Math.floor((slot * ROUND) / BEAT / slots) === beat)
          this.setOff(kind, slot, slots, round, bustleAt(bustle, beat))

    for (const passing of this.out) passing.mover.carryOn(this.blocked(passing, tram), BEAT)

    this.past[beat % MEMORY] = {
      tram,
      others: this.movers.map((m) => ({ at: m.lane, heading: m.heading, driven: !!m.vehicle })),
    }
  }

  private setOff(kind: number, slot: number, slots: number, round: number, share: number) {
    if (((slot * 7) % slots) / slots >= share) return

    const random = seeded(kind, slot, round)
    const mover = kind ? this.driver(random) : this.passerBy(random)

    this.out.push({ mover, round })
  }

  private passerBy(random: () => number) {
    const speed = 1.3 + random() * 0.5
    const who = stranger(random)

    return new Mover(this.quickEnough(() => this.streets.outing(random), speed), speed, who, 'walk')
  }

  private driver(random: () => number) {
    const vehicle = TRAFFIC[Math.floor(random() * TRAFFIC.length)]!
    const speed = SPEEDS[vehicle.split('-')[0] as Riding['model']] * (0.8 + random() * 0.2)
    const who = rider(random)
    const act = vehicle.startsWith('bicycle') ? 'ride' : vehicle.startsWith('scooter') ? 'scoot' : 'sit'
    const mover = new Mover(this.quickEnough(() => this.streets.drive(random), speed), speed, who, act, vehicle)

    return Object.assign(mover, { appears: false, vanishes: false })
  }

  private quickEnough(way: () => Point[], speed: number) {
    let walk = new Walk(way())

    for (let tries = 0; tries < 6 && walk.length / speed > LONGEST; tries++) walk = new Walk(way())

    return walk
  }

  /** Whether the tram, a car or someone crossing is in the way. */
  private blocked({ mover, round }: Passing, tram: number) {
    const { lane, heading, vehicle } = mover

    if (tramAhead({ at: lane, heading }, tram, vehicle ? 5 : 2.5)) return true
    if (!vehicle) return false

    const long = /bicycle|scooter/.test(vehicle) ? 3.5 : 6

    return this.out.some((o) => {
      if (o.mover === mover || (round % 2 === 0 && o.round !== round)) return false

      const { front, aside } = ahead(lane, heading, o.mover.lane)

      return front > 0.2 && front < (o.mover.vehicle ? long + 1.5 : long) && aside < 1.5
    })
  }
}

const bustleAt = (bustle: readonly Bustle[], beat: number) =>
  (bustle.findLast((b) => b.since <= beat * BEAT * 1000) ?? bustle[0])?.share ?? 0
