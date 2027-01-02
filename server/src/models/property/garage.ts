import { troubleText, type Vehicle, type VehicleModel } from '@singularity/shared'

import type { Aims } from '../people/aims.ts'

import type { Beach } from '../city/beach.ts'

import type { Simulation } from '../game/sim.ts'

import type { Vehicles } from './vehicles.ts'

import { clamp, hasMind, warm, type City, type Person } from '../game/world.ts'

/** Something someone can do about a vehicle. */
export interface Ride {
  step: 'hire' | 'buy' | 'invest' | 'give' | 'sell' | 'mend'
  vehicle: string
  /** The price they had in mind, so nothing changes between choosing and doing. */
  amount: number
  /** The child it's for. */
  child?: string
}

type Add = (ride: Ride, label: string, pull: number) => void

/** What people keep back after buying something with wheels or a mast. */
const KEEP_BACK = 150

/** How many times the price of a day's hire someone needs to have. */
const HIRE_MARGIN = 8

const LINES: Record<Ride['step'], string[]> = {
  hire: ['Just for the day. I’ll bring it back in one piece.', 'Does it always make that noise?'],
  buy: ['I’ll take it. No, don’t tell me about the insurance.', 'I’ve walked everywhere my whole life. Not any more.'],
  invest: ['Somebody’ll want to hire it. Somebody always does.', 'It can earn its keep.'],
  give: ['It’s yours. Look both ways. I mean it.', 'You’ll fall off twice, and then you’ll never fall off again.'],
  sell: ['It was good while it lasted.', 'I need the money more than I need the wheels.'],
  mend: ['How much? For that?', 'Just make it go again.'],
}

const PAPERWORK = { land: 'Kicking the tyres at the showroom', water: 'Looking at boats in the boatyard' }

interface Tools {
  city: City
  simulation: Simulation
  aims: Aims
}

/** The choices people make about getting around, and what comes of them. */
export class Garage {
  private readonly city: City
  private readonly simulation: Simulation
  private readonly vehicles: Vehicles
  private readonly beach: Beach
  private readonly aims: Aims

  constructor({ city, simulation, aims }: Tools) {
    this.city = city
    this.simulation = simulation
    this.vehicles = simulation.vehicles
    this.beach = simulation.beach
    this.aims = aims
  }

  lines(ride: Ride) {
    return LINES[ride.step]
  }

  options(p: Person, add: Add) {
    if (!p.overdueRent) this.hiring(p, add)
    if (!this.city.isAdult(p)) return

    if (!p.overdueRent) {
      this.buying(p, add)
      this.giving(p, add)
    }

    this.owning(p, add)
  }

  private on(v: Vehicle) {
    return this.vehicles.model(v).on
  }

  /** The best they can afford to hire on land and on water, when they have nothing to use already. */
  private hiring(p: Person, add: Add) {
    const money = this.city.moneyOf(p.id)
    const free = this.vehicles
      .all()
      .filter(
        (v) =>
          this.vehicles.isFree(v) &&
          v.owner !== p.id &&
          this.vehicles.oldEnough(p, v) &&
          money >= v.rent * HIRE_MARGIN,
      )
      .sort((a, b) => b.rent - a.rent)

    const wheels = this.favourite(p, free, free.find((v) => this.on(v) === 'land'))
    const boat = this.favourite(p, free, free.find((v) => this.on(v) === 'water'))
    const hire = (v: Vehicle, pull: number) =>
      add(
        { step: 'hire', vehicle: v.id, amount: v.rent },
        this.on(v) === 'water'
          ? `Hire ${this.vehicles.branded(v)} for ${v.rent} handsels and go out on the water`
          : `Hire ${this.vehicles.branded(v)} for the day for ${v.rent} handsels`,
        pull - (v.rent / money) * 5,
      )

    if (wheels && !this.vehicles.usedBy(p, 'land').length) hire(wheels, p.traits.bold + 0.2)
    if (boat && !this.vehicles.usedBy(p, 'water').length && this.beach.mayGo(p, 'sail'))
      hire(
        boat,
        this.beach.taste(p, 'sail') * this.simulation.weather.appeal() -
          0.1 +
          (this.simulation.spirits.isLow(p) ? 0.8 : 0),
      )
  }

  /** Out of all the makes of the same thing, the one that suits them. Bold people want speed, careful ones want it to last. */
  private favourite(p: Person, from: Vehicle[], like: Vehicle | undefined) {
    const suits = (v: Vehicle) => {
      const { speed, trouble } = this.vehicles.make(v)

      return (p.traits.bold * speed) / 8 - (1 - p.traits.bold) * trouble - (v.asking ?? v.rent * 20) / this.city.moneyOf(p.id)
    }

    return from.filter((v) => v.model === like?.model).sort((a, b) => suits(b) - suits(a))[0]
  }

  private funds(p: Person, v: Vehicle) {
    return this.city.moneyOf(p.id) + (this.wants(p, v) ? this.aims.savedFor(p, 'vehicle') : 0)
  }

  private wants(p: Person, v: Vehicle) {
    return p.aim?.kind === 'vehicle' && p.aim.doneAt === null && p.aim.model === v.model
  }

  private buyable(p: Person) {
    return this.vehicles
      .all()
      .filter(
        (v) => this.vehicles.forSale(v) && this.vehicles.deeds.mayBuy(p, v) && this.funds(p, v) >= v.asking! + KEEP_BACK,
      )
  }

  private buying(p: Person, add: Add) {
    const all = this.buyable(p)
    const owns = (on: VehicleModel['on']) => this.vehicles.deeds.ownedBy(p.id).some((v) => this.on(v) === on)
    const saving = p.aim?.kind === 'home' && p.aim.doneAt === null ? 0.8 : 0

    for (const on of ['land', 'water'] as const) {
      const fits = all.filter((v) => this.on(v) === on).sort((a, b) => b.asking! - a.asking!)
      const wanted = fits.find((v) => this.wants(p, v))
      const affordable = fits.filter((v) => v.asking! <= this.city.moneyOf(p.id) * 0.5)
      const best = this.favourite(p, wanted ? fits : affordable, wanted ?? affordable[0])

      if (!best || (owns(on) && !wanted)) continue

      add(
        { step: 'buy', vehicle: best.id, amount: best.asking! },
        `Buy ${this.vehicles.branded(best)} for ${best.asking} handsels. ${troubleText(this.vehicles.make(best))}`,
        (wanted ? 2.5 : 0) +
          p.traits.ambition * 0.9 -
          0.2 -
          saving +
          (p.job === 'courier' && on === 'land' ? 1 : 0) +
          (on === 'water' ? this.beach.taste(p, 'sail') * 0.4 - 0.5 : 0),
      )
    }

    const spare = all
      .filter((v) => v.asking! <= this.city.moneyOf(p.id) * 0.4 && v.model !== 'bicycle')
      .sort((a, b) => b.rent / b.asking! - a.rent / a.asking!)[0]

    if (spare)
      add(
        { step: 'invest', vehicle: spare.id, amount: spare.asking! },
        `Buy ${this.vehicles.branded(spare)} for ${spare.asking} handsels and hire it out`,
        p.traits.ambition * 2 - 1.5 - saving,
      )
  }

  private childrenOf(p: Person) {
    return this.city.living().filter((o) => o.guardian === p.id && !this.city.isAdult(o))
  }

  private giving(p: Person, add: Add) {
    const bicycle = this.buyable(p).find((v) => v.model === 'bicycle')
    const child =
      bicycle &&
      this.childrenOf(p).find((o) => this.vehicles.oldEnough(o, bicycle) && !this.vehicles.usedBy(o, 'land').length)

    if (child)
      add(
        { step: 'give', vehicle: bicycle.id, amount: bicycle.asking!, child: child.id },
        `Buy ${child.name} a bicycle for ${bicycle.asking} handsels`,
        p.traits.kind * 1.8 - 0.3,
      )
  }

  /** What an owner weighs up: fixing what's broken, and selling when money's short. */
  private owning(p: Person, add: Add) {
    const mine = this.vehicles.deeds.ownedBy(p.id)
    const broken = mine.find((v) => v.repair)
    const money = this.city.moneyOf(p.id)

    if (broken && money >= broken.repair + 40)
      add(
        { step: 'mend', vehicle: broken.id, amount: broken.repair },
        `Get ${broken.name} fixed for ${broken.repair} handsels`,
        1.8,
      )

    if (money >= 60 && !p.overdueRent) return

    const first = mine
      .filter((v) => v.until === null && this.vehicles.buyBackPrice(v) > 0)
      .filter((v) => !this.childrenOf(p).some((o) => o.id === v.user))
      .sort((a, b) => Number(!!a.user) - Number(!!b.user))[0]

    if (!first) return

    const price = this.vehicles.buyBackPrice(first)

    add(
      { step: 'sell', vehicle: first.id, amount: price },
      `Sell ${first.name} back to the ${this.on(first) === 'water' ? 'boatyard' : 'showroom'} for ${price} handsels`,
      first.user ? 0.9 : 1.6,
    )
  }

  /** Checks it can still happen, then does it. */
  settle(p: Person, ride: Ride, words: string): boolean {
    const v = this.vehicles.deeds.find(ride.vehicle)

    if (!v) return false
    if (ride.step === 'hire') return this.hire(p, v, ride.amount, words)
    if (!this.city.isAdult(p)) return false

    switch (ride.step) {
      case 'buy':
        return this.buy(p, v, ride.amount, words)
      case 'invest':
        return this.invest(p, v, ride.amount, words)
      case 'give':
        return this.give(p, v, ride, words)
      case 'sell':
        return this.sell(p, v, ride.amount, words)
      case 'mend':
        return this.mend(p, v, ride.amount)
    }
  }

  private visit(p: Person, v: Vehicle) {
    this.simulation.start(p, 'idle', PAPERWORK[this.on(v)], this.on(v) === 'water' ? 'boatyard' : 'showroom', 50)
  }

  private hire(p: Person, v: Vehicle, price: number, words: string) {
    const boat = this.on(v) === 'water'

    if (v.rent !== price || (boat && !this.beach.mayGo(p, 'sail')) || !this.vehicles.hire(p, v)) return false

    const owner = this.vehicles.deeds.owner(v)

    if (boat) this.beach.start(p, 'sail')
    else this.visit(p, v)

    this.city.remember(p, `I hired ${this.vehicles.a(v)} for the day.`, 3, owner ? [owner.id] : [])
    this.city.tell(
      boat ? 'fun' : 'money',
      [p.id, ...(owner ? [owner.id] : [])],
      `${p.name} hires ${this.vehicles.a(v)}`,
      words ? `“${words}”` : `${v.rent} handsels for the day${owner ? `, straight to ${owner.name}` : ''}.`,
      2,
    )

    return true
  }

  /** The salesperson, if they're at work. */
  private seller(p: Person) {
    return this.city.living().find((o) => o !== p && o.job === 'seller' && o.doing.what === 'work')
  }

  private buy(p: Person, v: Vehicle, price: number, words: string) {
    const before = this.vehicles.deeds.owner(v)

    if (v.asking !== price || !this.vehicles.deeds.mayBuy(p, v) || this.funds(p, v) < price) return false
    if (!this.vehicles.forSale(v)) return false

    if (this.wants(p, v)) this.aims.release(p, 'vehicle')

    if (!this.vehicles.buy(p, v)) return false

    const from = before ?? this.seller(p)

    this.visit(p, v)
    this.proud(p, v, price, before)
    if (from) for (const [a, b] of [[p, from], [from, p]] as const) warm(a, b.id, 3)

    this.city.tell(
      'money',
      [p.id, ...(from ? [from.id] : [])],
      from ? `${from.name} sells ${p.name} ${this.vehicles.a(v)}` : `${p.name} buys ${this.vehicles.a(v)}`,
      words ? `“${words}”` : `${price.toLocaleString('en')} handsels, and ${p.name} took the long way home.`,
      hasMind(p) ? (price >= 400 ? 4 : 3) : 2,
    )

    return true
  }

  private proud(p: Person, v: Vehicle, price: number, before: Person | null) {
    p.needs.calm = clamp(p.needs.calm + 15, 0, 100)
    this.simulation.spirits.move(p, 6)
    this.city.remember(
      p,
      `I bought ${this.vehicles.a(v)} for ${price}.`,
      price >= 400 ? 8 : 5,
      before ? [before.id] : [],
      this.on(v) === 'water' ? 'Out there nobody can ask me for anything.' : 'I can just go. Any time I like.',
    )
    if (before) this.city.remember(before, `I sold ${this.vehicles.a(v)} to ${p.name} for ${price}.`, 5, [p.id])
  }

  private invest(p: Person, v: Vehicle, price: number, words: string) {
    if (v.asking !== price || !this.vehicles.buy(p, v, null)) return false

    this.visit(p, v)
    this.city.remember(p, `I bought ${this.vehicles.a(v)} to hire out.`, 7, [], 'Let other people do the driving.')
    this.city.tell(
      'money',
      [p.id],
      `${p.name} goes into the hire business`,
      words ? `“${words}”` : `${v.name[0]!.toUpperCase()}${v.name.slice(1)} is ${v.rent} handsels a day, and ${p.name} keeps it.`,
      hasMind(p) ? 4 : 2,
    )

    return true
  }

  private give(p: Person, v: Vehicle, { amount, child: id }: Ride, words: string) {
    const child = this.childrenOf(p).find((o) => o.id === id)

    if (!child || v.asking !== amount || !this.vehicles.oldEnough(child, v) || !this.vehicles.buy(p, v, child))
      return false

    this.visit(p, v)
    warm(child, p.id, 8)
    this.simulation.spirits.move(child, 12)
    this.city.remember(child, `${p.name} bought me ${this.vehicles.a(v)}!`, 8, [p.id], 'Somebody noticed what I wanted.')
    this.city.remember(p, `I bought ${child.name} ${this.vehicles.a(v)}.`, 6, [child.id], 'Their face was worth every handsel.')
    this.city.tell(
      'change',
      [child.id, p.id],
      `${p.name} buys ${child.name} a bicycle`,
      words ? `“${words}”` : `${child.name} has been up and down the seafront eleven times.`,
      3,
    )

    return true
  }

  private sell(p: Person, v: Vehicle, price: number, words: string) {
    const wasUsed = v.user === p.id

    if (this.vehicles.buyBackPrice(v) !== price || !this.vehicles.sellBack(p, v)) return false

    this.visit(p, v)
    if (wasUsed) this.simulation.spirits.move(p, -5)
    this.city.remember(p, `I sold ${v.name} back for ${price}.`, 6, [], 'Things come and go. Rent day just comes.')
    this.city.tell(
      'money',
      [p.id],
      `${p.name} sells ${this.vehicles.a(v)}`,
      words ? `“${words}”` : `They got ${price} handsels for it, and walked home.`,
      3,
    )

    return true
  }

  private mend(p: Person, v: Vehicle, price: number) {
    if (v.repair !== price || !this.vehicles.mend(p, v)) return false

    this.visit(p, v)
    this.city.remember(p, `I paid ${price} to get ${v.name} going again.`, 4)

    return true
  }
}
