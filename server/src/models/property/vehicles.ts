import {
  CITY_OWNER,
  DAY,
  PLACES,
  SECOND_HAND,
  VEHICLES,
  aVehicle,
  isWet,
  makeOf,
  vehicleModel,
  type PlaceId,
  type Vehicle,
  type VehicleModel,
  type VehicleModelId,
  type VehicleView,
} from '@singularity/shared'

import { Climate } from '../city/climate.ts'

import { Deeds } from './property.ts'

import { bankOf, clamp, warm, type City, type JobId, type Person } from '../game/world.ts'

/** Who keeps the city moving. */
const CREW: JobId[] = ['taxi', 'seller']

/** What the city opens with: some to hire out for good, and some on the showroom floor. */
const FLEET: Partial<Record<VehicleModelId, { hire: number; sale: number }>> = {
  bicycle: { hire: 4, sale: 3 },
  scooter: { hire: 2, sale: 2 },
  runabout: { hire: 1, sale: 2 },
  tourer: { hire: 0, sale: 1 },
  motorboat: { hire: 2, sale: 2 },
  sailboat: { hire: 1, sale: 1 },
}

/** The showroom stops ordering more once there are this many, plus one for everyone living here. */
const MOST_SPARE = 25

const BOAT_NAMES = [
  'Kittiwake',
  'Second Wind',
  'Patience',
  'Salt & Vinegar',
  'Old Argument',
  'Marigold',
  'Tern',
  'Not Today',
  'Lantern',
  'Good Enough',
  'Petrel',
  'Late Again',
]

/** What the showroom gives for something it's buying back, as a share of its value. */
const BUY_BACK = 0.8

/** How many steps on the map someone walks in a minute. */
const WALKING_PACE = 30

/** Nobody gets anything out of the shed for less than this. */
const TOO_NEAR = 150

/** How much each minute of a trip tires someone. */
const TIRING = { walking: 0.08, riding: 0.02 }

/** How much more a courier gets done on wheels. */
const COURIER_ON_WHEELS = 1.2

const TAXI = { start: 5, per: 200 }

/** How often a taxi ride is worth a mention. */
const CHATTY = 0.05

const OVERHEARD = [
  'an opinion on everything from the tram to the mayor',
  'a story about a goat on the back seat',
  'the shortest short cut that took the longest',
  'both windows stuck open',
  'not one word the whole way, which was the best part',
]

const distance = (a: PlaceId, b: PlaceId) => Math.hypot(PLACES[a].x - PLACES[b].x, PLACES[a].y - PLACES[b].y)

/** Every bicycle, car and boat: who has it, who's hired it, and how people get from place to place. */
export class Vehicles {
  private readonly city: City
  private readonly weather: Climate
  readonly deeds: Deeds<Vehicle>

  constructor(city: City, weather = new Climate(city)) {
    this.city = city
    this.weather = weather
    this.deeds = new Deeds(
      city,
      () => this.all(),
      (v) => this.valueOf(v),
      (v) => this.model(v).upkeep,
    )
    if (!city.state.vehicles) this.found()
    this.relabel()
  }

  private get w() {
    return this.city.state
  }

  all() {
    return this.w.vehicles ?? []
  }

  /** Brings names and prices up to date in worlds saved with other ones. */
  private relabel() {
    for (const v of this.all()) {
      const { name, on, sold } = this.model(v)

      if (on === 'land' && sold) v.name = `the ${name}`
      if (v.until === null) v.rent = this.make(v).rent
      if (v.asking !== null) v.asking = this.valueOf(v)
    }
  }

  /** Opens the showroom and the boatyard, and looks for people to work there. */
  private found() {
    this.w.vehicles = []

    for (const [model, { hire, sale }] of Object.entries(FLEET) as [VehicleModelId, { hire: number; sale: number }][])
      for (let i = 0; i < hire + sale; i++) this.order(model, i < hire)

    this.order('taxi', true)

    for (const job of CREW)
      if (!this.city.living().some((p) => p.job === job) && !this.w.vacancies.some((v) => v.job === job))
        this.w.vacancies.push({ job, since: this.w.time })
  }

  /** Brings in a new vehicle, to hire out for good or to sell. */
  private order(model: VehicleModelId, kept: boolean, brand?: string) {
    const { name, on, makes } = vehicleModel(model)
    const colours = makes.filter((m) => !brand || m.brand === brand).flatMap((m) => m.colours)
    const same = this.all().filter((v) => v.model === model && colours.includes(v.colour)).length
    const boats = this.all().filter((v) => this.model(v).on === 'water').length
    const colour = colours[same % colours.length]!
    const { price, rent } = makeOf({ model, colour })
    const number = Math.floor(boats / BOAT_NAMES.length) + 1

    this.w.vehicles!.push({
      id: `${model}-${this.w.nextId++}`,
      kind: 'vehicle',
      name:
        on === 'water'
          ? `the ${BOAT_NAMES[boats % BOAT_NAMES.length]}${number > 1 ? ` ${number}` : ''}`
          : model === 'taxi'
            ? 'the city’s taxi'
            : `the ${name}`,
      place: on === 'water' ? 'boatyard' : 'showroom',
      model,
      colour,
      owner: CITY_OWNER,
      user: null,
      rent,
      asking: kept ? null : price,
      kept,
      since: this.w.time,
      until: null,
      used: kept,
      repair: 0,
    })
  }

  model(v: Vehicle): VehicleModel {
    return VEHICLES[v.model]
  }

  /** "a scooter", or a boat's own name. */
  a(v: Vehicle) {
    return this.model(v).on === 'water' ? v.name : aVehicle(v.model)
  }

  /** "a scooter by Sauri", for when someone's choosing one. */
  branded(v: Vehicle) {
    const made = `${aVehicle(v.model)} by ${this.make(v).brand}`

    return this.model(v).on === 'water' ? `${v.name}, ${made},` : made
  }

  make(v: Vehicle) {
    return makeOf(v)
  }

  valueOf(v: Vehicle) {
    return Math.round(this.make(v).price * (v.used ? SECOND_HAND : 1))
  }

  /** What the showroom would pay for it today. */
  buyBackPrice(v: Vehicle) {
    return Math.max(0, Math.round(this.valueOf(v) * BUY_BACK) - v.repair)
  }

  oldEnough(p: Person, v: Vehicle) {
    return this.city.ageOf(p) >= this.model(v).from
  }

  /** Everything someone has the use of, fastest first. */
  usedBy(p: Person, on?: VehicleModel['on']) {
    return this.all()
      .filter((v) => v.user === p.id && (!on || this.model(v).on === on))
      .sort((a, b) => this.make(b).speed - this.make(a).speed)
  }

  /** Something they can set off in now. */
  ready(p: Person, on: VehicleModel['on']) {
    return this.usedBy(p, on).find((v) => !v.repair && this.oldEnough(p, v)) ?? null
  }

  /** Whether anyone could hire it now. */
  isFree(v: Vehicle) {
    return !v.user && v.asking === null && !v.repair && this.model(v).sold
  }

  /** Pays for a day. Under-18s can only hire bicycles. */
  hire(p: Person, v: Vehicle) {
    if (!this.isFree(v) || v.owner === p.id || !this.oldEnough(p, v)) return false
    if (!this.city.pay(p.id, this.deeds.account(v), v.rent, `hired ${this.a(v)}`)) return false

    this.take(p, v)
    v.until = this.w.time + DAY

    return true
  }

  private take(p: Person, v: Vehicle) {
    v.user = p.id
    v.until = null
    v.since = this.w.time
  }

  private handBack(v: Vehicle) {
    v.user = null
    v.until = null
    v.since = this.w.time
  }

  /** Whether the keys could change hands today. */
  forSale(v: Vehicle) {
    return v.asking !== null && v.until === null && !v.repair && (!v.user || v.user === v.owner)
  }

  /** Buys it for someone to use, or to hire out when `user` is null. */
  buy(p: Person, v: Vehicle, user: Person | null = p) {
    return this.forSale(v) && this.deeds.buy(p, v) && this.handOver(v, user)
  }

  /** Buys it for someone with money from another account. */
  buyFor(p: Person, v: Vehicle, account: string) {
    return this.forSale(v) && this.deeds.buyFor(p, v, account) && this.handOver(v, p)
  }

  private handOver(v: Vehicle, user: Person | null) {
    this.handBack(v)
    if (user) this.take(user, v)
    v.used = true

    return true
  }

  /** Sells it back to the showroom, which puts it right and puts it up for sale. */
  sellBack(p: Person, v: Vehicle) {
    if (v.owner !== p.id || v.until !== null) return false

    return this.returnToCity(v, bankOf(p.id))
  }

  private returnToCity(v: Vehicle, to: string) {
    if (!this.deeds.sellBack(v, this.buyBackPrice(v), to)) return false

    this.handBack(v)
    v.repair = 0

    return true
  }

  mend(p: Person, v: Vehicle) {
    if (!v.repair || v.owner !== p.id || !this.city.pay(p.id, CITY_OWNER, v.repair, `repairs to ${v.name}`))
      return false

    v.repair = 0

    return true
  }

  hourly() {
    for (const v of this.all()) if (v.until !== null && v.until <= this.w.time) this.handBack(v)
  }

  /** A week's upkeep for owners, and new stock for the showroom. */
  weekly() {
    this.deeds.tax()

    for (const model of Object.keys(FLEET) as VehicleModelId[])
      for (const { brand } of vehicleModel(model).makes)
        if (
          this.all().length < MOST_SPARE + this.city.living().length &&
          !this.all().some((v) => v.model === model && v.asking !== null && this.make(v).brand === brand)
        )
          this.order(model, false, brand)
  }

  /** What someone leaves behind goes to their heir, or is sold for them if they're too young for it. */
  died(p: Person, heir: Person | null) {
    for (const v of this.usedBy(p)) this.handBack(v)

    if (heir) for (const v of this.deeds.ownedBy(p.id)) if (!this.oldEnough(heir, v)) this.returnToCity(v, bankOf(heir.id))

    const left = this.deeds.bequeath(p.id, heir?.id ?? null)

    for (const v of left) if (heir && !v.user) this.take(heir, v)

    if (heir && left.length)
      this.city.remember(heir, `${p.name} left me ${this.a(left[0]!)}.`, 8, [p.id], 'I’ll look after it the way they did.')
  }

  /** Takes someone across town by the best way they have. It changes how tired and how wet they arrive. */
  travel(p: Person, to: PlaceId) {
    const from = p.place

    p.riding = null

    if (this.city.ageOf(p) < 3) return

    if (to === 'sea' || from === 'sea') {
      const boat = to === 'sea' ? this.ready(p, 'water') : null

      if (boat) p.riding = { model: boat.model, colour: boat.colour }

      return
    }

    const far = distance(from, to)
    const own = far >= TOO_NEAR ? this.ready(p, 'land') : null
    const ride = own ?? (this.takeTaxi(p, far) ? this.taxi() : null)
    const model = ride && this.model(ride)
    const minutes = far / WALKING_PACE / (ride ? this.make(ride).speed : 1)

    if (ride) p.riding = { model: ride.model, colour: ride.colour }
    if (!model?.roof) this.weather.outFor(p, minutes)

    p.needs.rest = clamp(p.needs.rest - minutes * (model ? TIRING.riding : TIRING.walking), 0, 100)
  }

  private taxi() {
    return this.all().find((v) => v.model === 'taxi') ?? null
  }

  fare(far: number) {
    return TAXI.start + Math.round(far / TAXI.per)
  }

  /** Whoever's driving the taxi now. */
  driver() {
    return this.city.living().find((p) => p.job === 'taxi' && p.doing.what === 'work') ?? null
  }

  /** People pay for a taxi when it's wet, far or they're worn out, if they can spare it. */
  private takeTaxi(p: Person, far: number) {
    const driver = this.driver()
    const fare = this.fare(far)

    if (!driver || driver === p || p.job === 'taxi' || far < TOO_NEAR * 2) return false
    if (!this.city.isAdult(p) || this.city.moneyOf(p.id) < fare * 15) return false

    const wish =
      (isWet(this.weather.now) ? 0.45 : 0) +
      (p.needs.rest < 35 ? 0.3 : 0) +
      (far > 800 ? 0.15 : 0) +
      (p.health < 40 ? 0.4 : 0)

    if (this.city.random() >= wish || !this.city.pay(p.id, bankOf(driver.id), fare, 'taxi fare')) return false

    this.chat(p, driver, fare)

    return true
  }

  private chat(p: Person, driver: Person, fare: number) {
    if (this.city.random() > CHATTY) return

    for (const [a, b] of [
      [p, driver],
      [driver, p],
    ] as const)
      if ((a.relationships[b.id]?.closeness ?? 0) < 20) warm(a, b.id, 2)

    this.city.tell(
      'talk',
      [p.id, driver.id],
      `${p.name} takes a taxi`,
      `${fare} handsels, ${driver.name} at the wheel, and ${this.city.pick(OVERHEARD)}.`,
      1,
    )
  }

  /** How much more someone gets done at work because of how they get about. */
  pace(p: Person) {
    return p.job === 'courier' && this.ready(p, 'land') ? COURIER_ON_WHEELS : 1
  }

  /** What turning up in their own vehicle does for someone's standing. */
  pride(p: Person) {
    return Math.max(
      0,
      ...this.usedBy(p)
        .filter((v) => v.owner === p.id && !v.repair)
        .map((v) => this.model(v).pride),
    )
  }

  /** How someone would say what they get about in. */
  describe(p: Person) {
    const list = new Intl.ListFormat('en-GB')
    const own = this.deeds.ownedBy(p.id)
    const hired = this.usedBy(p).filter((v) => v.until !== null)
    const lent = this.usedBy(p).filter((v) => v.until === null && v.owner !== p.id)
    const broken = own.filter((v) => v.repair)
    const named = (v: Vehicle) => this.branded(v).replace(/,$/, '')

    return [
      own.length ? `You own ${list.format(own.map(named))}.` : '',
      hired.length ? `You’ve hired ${list.format(hired.map(named))} for the day.` : '',
      lent.length ? `You ride ${list.format(lent.map(named))}.` : '',
      ...broken.map((v) => `${v.name[0]!.toUpperCase()}${v.name.slice(1)} needs ${v.repair} handsels of repairs.`),
    ]
      .filter(Boolean)
      .join(' ')
  }

  view(v: Vehicle): VehicleView {
    return {
      id: v.id,
      name: v.name,
      model: v.model,
      colour: v.colour,
      owner: { id: v.owner, name: this.deeds.owner(v)?.name ?? 'The city' },
      user: v.user ? { id: v.user, name: this.city.nameOf(v.user) } : null,
      hired: v.until !== null,
      free: this.isFree(v),
      rent: v.rent,
      asking: this.forSale(v) ? v.asking : null,
      used: v.used,
      broken: v.repair > 0,
    }
  }

  /** What someone owns or has the use of, for their page. */
  garage(p: Person) {
    return this.all()
      .filter((v) => v.owner === p.id || v.user === p.id)
      .map((v) => this.view(v))
  }
}
