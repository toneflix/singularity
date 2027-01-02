import {
  CITY_OWNER,
  DAY,
  FURNITURE,
  ROOMS,
  SHELLS,
  areaOf,
  furnitureOf,
  overlap,
  thingName,
  underWindow,
  type Colour,
  type FurnitureId,
  type Spot,
  type Thing,
} from '@singularity/shared'

import { MOST_THINGS, type Belongings } from './belongings.ts'

import type { Simulation } from '../game/sim.ts'

import { quirk } from '../people/wardrobe.ts'

import { awake, cashOf, clamp, warm, type City, type Person } from '../game/world.ts'

/** Something someone can do with furniture: theirs, or something at the market. */
export type Errand =
  | { step: 'buy'; kind: FurnitureId; colour: Colour; price: number; used: number | null }
  | { step: 'move'; thing: number; spot: Spot; helper: string | null }
  | { step: 'sell'; thing: number; amount: number }

type Add = (errand: Errand, label: string, pull: number) => void

const BETWEEN_SHOPPING = 4 * DAY

/** Once things are where someone wants them, they stay there a while. */
const BETWEEN_MOVES = 3 * DAY

/** How likely a free moment at home is to make someone look at the room and think. */
const OFTEN = 0.35

const BETWEEN_GIFTS = 10 * DAY

/** How long people hang on to something before they'd give it away. */
const STILL_NEW = 14 * DAY

/** What the stall pays and asks, as a share of the price when new. */
const SECOND_HAND = { pays: 0.4, asks: 0.6 }

/** What people keep back when they can't go on without a bed. */
const KEEP_BACK = 40

/** The share of its weight it takes to get something across a room. */
const EFFORT = 0.6

/** The heaviest thing people give away on a whim. */
const PRESENT = 15

const TOYS: FurnitureId[] = ['toy_box', 'teddy']

const TOGETHER = ['Left a bit. No, your left.', 'Mind your fingers. Mind my fingers.', 'Lift with your legs. So they say.']

const LINES: Record<Errand['step'], string[]> = {
  buy: ['It’s exactly what the room needed.', 'Don’t wrap it. I know exactly where it’s going.', 'I’ve been walking past it all week.'],
  move: ['There. That’s better.', 'It was in the wrong place all along.', 'Now the room makes sense.'],
  sell: ['Look after it. It’s been a good one.', 'It’s only a thing. That’s what I keep telling myself.'],
}

/** The choices people make about the things they own, and what comes of them. */
export class Furnishing {
  private readonly city: City
  private readonly simulation: Simulation
  private readonly things: Belongings

  constructor(city: City, simulation: Simulation) {
    this.city = city
    this.simulation = simulation
    this.things = simulation.homes.things
  }

  private get now() {
    return this.city.state.time
  }

  lines(errand: Errand) {
    return errand.step === 'move' && errand.helper ? TOGETHER : LINES[errand.step]
  }

  options(p: Person, add: Add) {
    if (p.place === p.home) this.moving(p, add)
    if (this.city.isAdult(p)) this.selling(p, add)
  }

  /** Buying, while the market's open and the rent is paid. */
  shopping(p: Person, add: Add) {
    const needsBed = !this.things.hasBed(p)

    if (!p.address || this.things.ownedBy(p.id).length >= MOST_THINGS) return
    if (!needsBed && this.now - (p.lastFurnished ?? p.arrived) < BETWEEN_SHOPPING) return

    const money = this.city.moneyOf(p.id)
    const wanted = (Object.keys(FURNITURE) as FurnitureId[])
      .map((kind) => ({ kind, want: this.longing(p, kind, needsBed) }))
      .sort((a, b) => b.want - a.want)
      .slice(0, 6)

    for (const { kind, want } of wanted) {
      const needed = needsBed && !!furnitureOf(kind).sleeps
      const { price, used, colour } = this.offer(p, kind)

      if (needed ? price + KEEP_BACK > money : price * 3 > money) continue
      if (!this.things.hasRoomFor(p, kind)) continue

      add(
        { step: 'buy', kind, colour, price, used },
        `Buy a ${used === null ? '' : 'second-hand '}${thingName({ kind, colour })}${furnitureOf(kind).brand ? ` by ${furnitureOf(kind).brand}` : ''} for ${price} handsels`,
        want - 0.4,
      )

      return
    }
  }

  /** What someone would pay for something, new or off the second-hand stall. */
  private offer(p: Person, kind: FurnitureId) {
    const { price } = FURNITURE[kind]
    const used = this.things.stall().find((t) => t.kind === kind)

    return used && price * 6 > this.city.moneyOf(p.id)
      ? { price: this.usedPrice(kind), used: used.id, colour: used.colour }
      : { price, used: null, colour: this.things.colour(p, kind) }
  }

  private usedPrice(kind: FurnitureId) {
    return Math.ceil(FURNITURE[kind].price * SECOND_HAND.asks)
  }

  /** How much someone would like something in their home. It follows from who they are and what's there. */
  private longing(p: Person, kind: FurnitureId, needsBed: boolean) {
    const here = this.things.around(p)
    const count = (k: FurnitureId) => here.filter((t) => t.kind === k).length
    const household = this.simulation.homes.household(p)
    const { social, ambition } = p.traits

    if (furnitureOf(kind).sleeps) return needsBed ? (kind === 'bed' ? 3 : 2.4) : -3
    if (TOYS.includes(kind))
      return household.some((o) => this.city.ageOf(o) < 13) ? 1 + p.traits.kind - count(kind) * 2 : -3
    if (kind === 'chair') return count('chair') < household.length && count('table') ? 1.4 : -1

    const lean: Partial<Record<FurnitureId, number>> = {
      bookshelf: (1 - social) * 0.8,
      tv: (100 - p.needs.company) / 120,
      radio: (100 - p.needs.company) / 150,
      plant: (100 - p.needs.calm) / 150,
      piano: ambition - 0.2,
      desk: ambition * 0.5,
      wardrobe: this.simulation.wardrobe.eye(p) * 0.5,
      sofa: social * 0.5,
    }

    return quirk(`${p.id}:${kind}`) * 0.7 + FURNITURE[kind].cosy * 0.25 + (lean[kind] ?? 0) - count(kind) * 1.3
  }

  private moving(p: Person, add: Add) {
    if (!p.address || this.city.random() > OFTEN) return
    if (this.now - (p.lastRearranged ?? p.movedAt ?? p.arrived) < BETWEEN_MOVES) return

    const mine = this.things.ownedBy(p.id)

    if (!mine.length) return

    const t = mine.find((x) => !x.spot && this.things.hasRoomFor(p, x.kind)) ?? this.city.pick(mine)
    const spot = this.things.place(p, t, t.spot ?? undefined)
    const helper = this.helperFor(p, t)

    if (!spot || helper === undefined) return

    add(
      { step: 'move', thing: t.id, spot, helper: helper?.id ?? null },
      `${t.spot ? 'Move' : 'Unpack'} the ${thingName(t)}${t.spot ? '' : ' and put it'} ${t.spot ? this.where(p, t, spot).replace(/^in the/, 'into the') : this.where(p, t, spot)}${helper ? `, with ${helper.name}’s help` : ''}`,
      (t.spot ? 0.3 : 1.2) + (60 - p.needs.calm) / 80 + quirk(`${p.id}:tidy`) * 0.5,
    )
  }

  /** Who'd help carry something. Null when no help is needed, and undefined when it is and nobody's there. */
  private helperFor(p: Person, t: Thing): Person | null | undefined {
    const lift = this.simulation.body(p).lift
    const needed = FURNITURE[t.kind].weight * EFFORT

    if (lift >= needed) return null

    return this.city
      .living()
      .filter((o) => o !== p && o.place === p.place && awake(o) && this.city.ageOf(o) >= 13)
      .filter((o) => o.address === p.address || (p.relationships[o.id]?.closeness ?? 0) >= 20)
      .find((o) => lift + this.simulation.body(o).lift >= needed)
  }

  /** How someone would say where something is going. */
  private where(p: Person, t: Thing, spot: Spot) {
    const room = ROOMS[this.things.model(p)!][spot.room]!

    if (t.spot?.room !== spot.room) return `in the ${room.name}`

    const { w, d } = SHELLS[room.kind]
    const area = areaOf(t.kind, spot)
    const wide = { x: area.x - 1, y: area.y - 1, w: area.w + 2, d: area.d + 2 }
    const beside = this.things
      .around(p)
      .filter((o) => o.id !== t.id && o.spot!.room === spot.room && !furnitureOf(o.kind).flat)
      .find((o) => overlap(wide, areaOf(o.kind, o.spot!)))

    if (underWindow(room.kind, t.kind, spot)) return 'under the window'
    if (beside) return `next to the ${FURNITURE[beside.kind].name}`
    if ((area.x === 0 || area.x + area.w === w) && (area.y === 0 || area.y + area.d === d)) return 'into the corner'

    return 'across the room'
  }

  private selling(p: Person, add: Add) {
    const broke = this.city.moneyOf(p.id) < 60 || p.overdueRent > 0
    const mine = this.things.ownedBy(p.id).filter((t) => !t.parcel)
    const spare = mine.filter((t) => (broke ? !furnitureOf(t.kind).sleeps : p.address && !t.spot))
    const t = spare.sort(
      (a, b) => Number(!!a.from) - Number(!!b.from) || FURNITURE[b.kind].price - FURNITURE[a.kind].price,
    )[0]

    if (!t || (!broke && this.things.hasRoomFor(p, t.kind))) return

    const amount = Math.floor(FURNITURE[t.kind].price * SECOND_HAND.pays)

    add(
      { step: 'sell', thing: t.id, amount },
      `Sell your ${thingName(t)}${t.from ? `, which ${t.from.name} gave you,` : ''} for ${amount} handsels`,
      (broke ? 1.1 : 0.5) - (t.from ? 1.5 : 0),
    )
  }

  /** Something of someone's that a friend hasn't got and would like. */
  present(p: Person, o: Person): Thing | null {
    const recent = p.memories.some((m) => m.gave && this.now - m.at < BETWEEN_GIFTS)
    const mine = this.things.ownedBy(p.id)

    if (recent || mine.length < 4 || this.city.ageOf(o) < 3 || this.things.ownedBy(o.id).length >= MOST_THINGS)
      return null

    const theirs = new Set([...this.things.ownedBy(o.id), ...this.things.around(o)].map((t) => t.kind))
    const child = this.city.ageOf(o) < 13

    return (
      mine.find(
        (t) =>
          !t.from &&
          !t.parcel &&
          this.now - t.since >= STILL_NEW &&
          !theirs.has(t.kind) &&
          furnitureOf(t.kind).weight <= PRESENT &&
          t.kind !== 'chair' &&
          (child || !TOYS.includes(t.kind)) &&
          this.things.hasRoomFor(o, t.kind),
      ) ?? null
    )
  }

  give(p: Person, o: Person, id: number, words: string) {
    const t = this.things.find(id)

    if (!t || t.owner !== p.id || o.place !== p.place || !awake(o)) return false
    if (this.things.ownedBy(o.id).length >= MOST_THINGS) return false

    const name = thingName(t)

    this.things.pass(t, o, p)
    warm(o, p.id, 9)
    warm(p, o.id, 4)
    o.needs.calm = clamp(o.needs.calm + 12, 0, 100)
    this.city.remember(p, `I gave ${o.name} my ${name}.`, 5, [o.id])
    p.memories.at(-1)!.gave = true
    this.city.remember(
      o,
      `${p.name} gave me their ${name}.`,
      7,
      [p.id],
      'A room feels different with something in it that somebody gave you.',
    )
    this.city.tell(
      'talk',
      [p.id, o.id],
      `${p.name} gives ${o.name} a ${name}`,
      words ? `“${words}”` : `${o.name} already knows where it’s going.`,
      3,
    )

    return true
  }

  /** Checks an errand still makes sense, then does it. */
  settle(p: Person, errand: Errand, words: string): boolean {
    if (errand.step === 'buy') return this.buy(p, errand, words)

    const t = this.things.find(errand.thing)

    if (!t || t.owner !== p.id) return false

    return errand.step === 'move' ? this.move(p, t, errand, words) : this.sell(p, t, errand.amount, words)
  }

  private buy(p: Person, { kind, colour, price, used }: Errand & { step: 'buy' }, words: string) {
    const old = used === null ? null : this.things.find(used)
    const name = thingName({ kind, colour })

    if (!this.city.isAdult(p) || !p.address || this.things.ownedBy(p.id).length >= MOST_THINGS) return false
    if (used !== null && (old?.owner !== CITY_OWNER || old.kind !== kind)) return false
    if (price !== (old ? this.usedPrice(kind) : FURNITURE[kind].price) || !this.things.hasRoomFor(p, kind)) return false
    if (!this.city.pay(p.id, 'city', price, `a ${name} from the market`)) return false

    this.things.pass(old ?? this.things.add(p, kind, colour), p)
    p.lastFurnished = this.now
    p.needs.calm = clamp(p.needs.calm + 12, 0, 100)
    this.simulation.start(p, 'idle', 'Looking at furniture in the market', 'square', 60)
    this.city.remember(p, `I bought a ${name} for ${this.alone(p) ? 'my' : 'our'} place.`, 5, [], 'It’s starting to feel like home.')
    this.city.tell(
      'money',
      [p.id],
      `${p.name} buys a ${name}`,
      words
        ? `“${words}”`
        : old
          ? `${price} handsels, second-hand. Nobody asked about the scratch.`
          : FURNITURE[kind].weight > PRESENT
            ? `${price} handsels, and two flights of stairs.`
            : `${price} handsels, carried home under one arm.`,
      price >= 200 ? 3 : 2,
    )

    return true
  }

  private alone(p: Person) {
    return this.simulation.homes.household(p).length === 1
  }

  private move(p: Person, t: Thing, { spot, helper }: Errand & { step: 'move' }, words: string) {
    const model = this.things.model(p)
    const friend = helper ? this.city.state.people[helper] : undefined

    if (!model || p.place !== p.home || !this.things.canStand(p, t, spot)) return false
    if (this.helperFor(p, t) === undefined || (helper && (!friend?.alive || friend.place !== p.place))) return false

    const where = this.where(p, t, spot)
    const name = thingName(t)

    t.spot = spot
    p.lastRearranged = this.now
    p.needs.calm = clamp(p.needs.calm + 8, 0, 100)

    if (friend) {
      warm(p, friend.id, 4)
      warm(friend, p.id, 3)
      this.city.remember(p, `${friend.name} helped me shift the ${name}.`, 4, [friend.id])
      this.city.remember(friend, `I helped ${p.name} shift the ${name}.`, 3, [p.id])
    }

    this.city.tell(
      'change',
      [p.id, ...(friend ? [friend.id] : [])],
      friend ? `${p.name} and ${friend.name} move the ${name}` : `${p.name} moves the ${name}`,
      `${words ? `“${words}” ` : ''}It’s ${where.replace(/^into/, 'in').replace('across', 'on the other side of')} now.`,
      1,
    )

    return true
  }

  private sell(p: Person, t: Thing, amount: number, words: string) {
    const name = thingName(t)
    const { from } = t

    if (amount !== Math.floor(FURNITURE[t.kind].price * SECOND_HAND.pays)) return false
    if (!this.city.isAdult(p) || !this.city.transfer(CITY_OWNER, cashOf(p.id), amount, `a second-hand ${name}`)) return false

    this.things.toStall(t)
    p.needs.calm = clamp(p.needs.calm - (from ? 10 : 0), 0, 100)
    this.city.remember(
      p,
      `I sold my ${name} for ${amount}.`,
      from ? 7 : 5,
      [],
      from ? 'Some things are worth more than what you get for them.' : 'You find out what you can live without.',
    )
    this.city.tell(
      'money',
      [p.id],
      `${p.name} sells the ${name}`,
      words ? `“${words}”` : `${amount} handsels, and a gap on the floor where it used to be.`,
      from ? 3 : 2,
      from ? `It was from ${from.name}.` : undefined,
    )

    return true
  }
}
