import { FURNITURE, bundleOf, contentsOf, listText, piecesIn, samePiece, type Bundle } from '@singularity/shared'
import { MOST_THINGS } from '../property/belongings.ts'
import type { Decisions } from '../story/moments.ts'
import type { Simulation } from '../game/sim.ts'
import { Sorry } from '../../sorry.ts'
import { clamp, type City, type Person } from '../game/world.ts'

/** How long after a parcel came the world has surely been saved with it. */
const KEPT_AFTER = 10 * 60_000

/** Gets what handlers buy for their characters to them. */
export interface Courier {
  /** Hands over what a payment was for. Says no when whoever it was for is gone. Doing it twice changes nothing. */
  deliver(parcel: string, person: string, bundle: string): boolean
  /** Whether it came long enough ago that it can't get lost any more. */
  hasArrived(parcel: string): boolean
  /** Takes back what a refunded payment was for. */
  sendBack(parcel: string, person: string): void
}

/** Brings sets from the shop to people's doors. They never find out who sent them. */
export class Parcels implements Courier {
  private readonly city: City
  private readonly simulation: Simulation
  private readonly decisions: Decisions

  constructor(city: City, simulation: Simulation, decisions: Decisions) {
    this.city = city
    this.simulation = simulation
    this.decisions = decisions
  }

  private get things() {
    return this.simulation.homes.things
  }

  /** Refuses a set that someone couldn't use. */
  check(p: Person, bundle: Bundle) {
    const pieces = piecesIn(bundle)

    if (this.city.ageOf(p) < 3) throw new Sorry(`${p.name} is too little for this. Wait until they’re three.`)
    if (pieces.length && pieces.every((x) => p.wardrobe?.some((o) => samePiece(o, x))))
      throw new Sorry(`${p.name} already has this.`)
    if (!bundle.furnish.length) return
    if (!p.address) throw new Sorry(`${p.name} has nowhere to put furniture. They need a home first.`)
    if (this.things.ownedBy(p.id).length + bundle.furnish.length > MOST_THINGS)
      throw new Sorry(`${p.name} hasn’t got room for any more furniture.`)
  }

  deliver(parcel: string, person: string, name: string) {
    const parcels = (this.city.state.parcels ??= [])

    if (parcels.some(({ id }) => id === parcel)) return true

    const p = this.city.state.people[person]
    const bundle = bundleOf(name)

    if (!p?.alive || !bundle) return false

    if (piecesIn(bundle).length) this.simulation.wardrobe.receive(p, bundle.wear, parcel)
    this.things.receive(p, bundle.furnish, parcel)
    parcels.push({ id: parcel, at: Date.now() })
    this.tell(p, bundle)

    return true
  }

  hasArrived(parcel: string) {
    const parcels = this.city.state.parcels ?? []
    const found = parcels.find(({ id }) => id === parcel)

    if (!found || Date.now() - found.at < KEPT_AFTER) return false

    parcels.splice(parcels.indexOf(found), 1)

    return true
  }

  sendBack(parcel: string, person: string) {
    const p = this.city.state.people[person]

    if (p?.alive) this.simulation.wardrobe.sendBack(p, parcel)
    this.things.sendBack(parcel)
  }

  private tell(p: Person, bundle: Bundle) {
    const inside = listText(contentsOf(bundle))
    const believes = p.traits.faith > 0.5
    const heavy = bundle.furnish.some(({ kind }) => FURNITURE[kind].weight > 20)

    this.city.remember(
      p,
      `A delivery came with my name on it: ${inside}. I never ordered it.`,
      7,
      [],
      'Somebody out there knows what I like.',
    )
    p.needs.calm = clamp(p.needs.calm + 15, 0, 100)
    this.simulation.spirits.move(p, 8)
    this.decisions.aware(p, believes ? 4 : 2)
    this.city.tell(
      'money',
      [p.id],
      `A delivery comes for ${p.name}`,
      `It’s ${inside}. ${
        believes
          ? `There’s no note, but ${p.name} has a good idea who sent it.`
          : heavy
            ? `${p.name} asks the driver twice if it’s the right address.`
            : `${p.name} turns the box over, looking for a note.`
      }`,
      4,
    )
  }
}
