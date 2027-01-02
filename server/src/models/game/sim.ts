import {
  DAY,
  HOUR,
  YEAR,
  abilities,
  dayOf,
  hourOf,
  isCovered,
  isHot,
  isOutdoors,
  type PlaceId,
  type Weather,
} from '@singularity/shared'

import { Climate } from '../city/climate.ts'

import { Beach } from '../city/beach.ts'

import { Fending } from '../people/fending.ts'

import { Homes } from '../property/homes.ts'

import { JOBS, SUITS } from '../people/jobs.ts'

import { PersonFactory } from './seed.ts'

import { Spirits } from '../people/spirits.ts'

import { Vehicles } from '../property/vehicles.ts'

import { Standing } from '../people/standing.ts'

import { Wardrobe } from '../people/wardrobe.ts'

import {
  City,
  awake,
  bankOf,
  cashOf,
  clamp,
  hasMind,
  savingsOf,
  trustOf,
  warm,
  type Doing,
  type JobId,
  type Person,
  type Trigger,
} from './world.ts'

export const RENT_DAYS = 7

export const PRICES = { grocer: 12, bakery: 9, bar: 16, clinic: 25 }

/** What the city would like to keep in its purse. The council nudges the levy to stay near it. */
const TREASURY_TARGET = 20000

const AID_COST = 8
const MOST_REMEMBERED = 50

const LEISURE: { place: PlaceId; text: string; pull: (p: Person, weather: Weather) => number }[] = [
  { place: 'pier', text: 'Watching the boats from the pier', pull: (p) => 1 + (100 - p.needs.calm) / 40 },
  { place: 'square', text: 'Wandering round the market', pull: (p) => 1 + p.traits.social },
  { place: 'bar', text: 'Having a quiet drink at the Anchor', pull: (p) => p.traits.social * 2.2 },
  { place: 'chapel', text: 'Sitting in the chapel', pull: (p) => p.traits.faith * 2 },
  { place: 'pier', text: 'Cooling off with both feet in the water', pull: (_, w) => (isHot(w) ? 2 : 0) },
  { place: 'square', text: 'Throwing snowballs in the square', pull: (_, w) => (w.sky === 'snow' ? 2.5 : 0) },
]

export const CHILDRENS_HOME = 'city'

const NEW_NAMES = [
  ['Ansel', 'he'],
  ['Bea', 'she'],
  ['Corin', 'they'],
  ['Dara', 'she'],
  ['Emil', 'he'],
  ['Fern', 'she'],
  ['Gil', 'he'],
  ['Hana', 'she'],
  ['Ines', 'she'],
  ['Jory', 'he'],
  ['Lark', 'they'],
  ['Marlo', 'he'],
  ['Noor', 'she'],
  ['Orla', 'she'],
  ['Perrin', 'he'],
  ['Rue', 'they'],
  ['Silas', 'he'],
  ['Tova', 'she'],
  ['Uma', 'she'],
  ['Wick', 'he'],
] as const

const SURNAMES = ['Alder', 'Bright', 'Cole', 'Dunmore', 'Everly', 'Frost', 'Gale', 'Harrow', 'Ives', 'Keel']

/** The everyday life of the city: needs, work, money, age and politics. */
export class Simulation {
  private readonly city: City
  readonly fending: Fending
  readonly wardrobe: Wardrobe
  readonly standing: Standing
  readonly weather: Climate
  readonly spirits: Spirits
  readonly beach: Beach
  readonly homes: Homes
  readonly vehicles: Vehicles

  constructor(city: City) {
    this.city = city
    this.fending = new Fending(city, this)
    this.weather = new Climate(city)
    this.wardrobe = new Wardrobe(city, this.weather)
    this.spirits = new Spirits(city)
    this.homes = new Homes(city, this.spirits)
    this.vehicles = new Vehicles(city, this.weather)
    this.standing = new Standing(city, this.wardrobe, this.homes, this.vehicles)
    this.beach = new Beach({ city, simulation: this })

    for (const p of city.living()) this.wardrobe.settle(p)
    for (const p of city.living()) this.homes.things.settle(p)
    for (const p of city.living()) this.standing.start(p)
  }

  private get w() {
    return this.city.state
  }

  /** Moves the world forward by one game minute. Everything here is plain code: no AI, no waiting. */
  tick() {
    this.w.time++
    if (this.w.time % 10 === 0) for (const p of this.city.living()) this.live(p)
    if (this.w.time % HOUR === 0) this.hourly()
    if (this.w.time % DAY === 0) this.daily()
  }

  start(p: Person, what: Doing['what'], text: string, place: PlaceId, minutes: number) {
    if (p.place !== place && (p.place === p.home || isOutdoors(place)))
      this.wardrobe.wrapUp(p, what === 'work' ? 'work' : 'free')

    if (p.place !== place) this.vehicles.travel(p, place)

    p.doing = { what, text, since: this.w.time, until: this.w.time + minutes }
    p.place = place

    if (isCovered(place)) this.wardrobe.comeIn(p)
  }

  /** Gives someone something to deal with at their next moment. */
  give(p: Person, trigger: Trigger) {
    if (!p.alive || p.waiting.length >= 4) return
    p.waiting.push(trigger)
    p.nextMoment = Math.min(p.nextMoment, this.w.time)
  }

  /** Ten minutes of someone's life. */
  private live(p: Person) {
    const asleep = p.doing.what === 'sleep'
    const n = p.needs
    const h = 1 / 6

    n.food = clamp(n.food - (asleep ? 1.6 : 3.4) * this.body(p).appetite * h, 0, 100)
    n.rest = clamp(n.rest + this.restChange(p) * h, 0, 100)

    const company =
      !asleep &&
      this.city
        .living()
        .some((o) => o !== p && o.place === p.place && awake(o) && (p.relationships[o.id]?.closeness ?? 0) > 20)

    n.company = clamp(n.company + (company ? 2.2 : asleep ? -0.8 : this.voices(p) ? -1.2 : -2.4) * h, 0, 100)

    n.calm = clamp(n.calm + this.calmChange(p) * h, 0, 100)
    this.spirits.live(p, h)
    if (p.doing.what === 'play') this.beach.live(p, h)

    const starving = n.food < 4

    p.health = clamp(p.health + (starving ? -1.5 : n.rest < 3 ? -0.4 : 0.35) * h, 0, 100)
    if (p.health <= 0) return this.die(p, starving ? 'hunger' : 'illness')
    if (p.alone) this.fending.live(p)
    if (!p.alive) return

    this.weather.live(p)

    if (this.w.time >= p.doing.until) this.next(p)
    else if (this.weather.drivesIn(p)) this.goIn(p)
  }

  /** Gives up on being outside and goes home to dry off, warm up or cool down. */
  private goIn(p: Person) {
    const text = { soaked: 'Drying off at home', cold: 'Warming up at home', hot: 'Cooling off indoors' }

    this.start(p, 'rest', text[this.weather.exposure(p) ?? 'soaked'], p.home, 90)
  }

  /** What someone's body can do. People who were here from the start are average. */
  body(p: Person) {
    return abilities(p.look ?? { build: 'average', height: 'average' }, this.city.ageOf(p))
  }

  /** How much more or less rested an hour like this one makes someone. */
  private restChange(p: Person) {
    const { bed, seat } = this.homes.things.comfort(p)

    switch (p.doing.what) {
      case 'sleep':
        return bed ? 10 : 7.5
      case 'rest':
        return p.place === p.home && seat ? 5 : 4
      case 'work':
        return -7
      default:
        return -5
    }
  }

  /** Whether someone has the radio or something like it for company at home. */
  private voices(p: Person) {
    return (
      p.place === p.home && ['idle', 'rest'].includes(p.doing.what) && this.homes.things.comfort(p).voices
    )
  }

  /** How much calmer or more anxious an hour like this one makes someone. */
  private calmChange(p: Person) {
    if (p.doing.what === 'sleep') return 0.6 + this.homes.comfortOf(p) * 0.2 + this.homes.things.comfort(p).cosy * 0.3

    if (p.doing.what === 'play' && p.needs.food >= 20) return this.beach.calm(p)

    const broke = this.city.moneyOf(p.id) < 20 && this.city.isAdult(p)

    if (broke || p.overdueRent) return -2.5
    if (p.needs.food < 20) return -4
    if (p.doing.what === 'idle') return 3 + (p.place === p.home ? this.homes.things.comfort(p).cosy * 1.5 : 0)

    return p.needs.company < 25 ? -2 : -1.4
  }

  /** What someone does next in an ordinary day. */
  private next(p: Person) {
    if (this.city.ageOf(p) < 3) return this.fending.babyDay(p)
    if (p.doing.what === 'work') this.finishShift(p)
    if (p.doing.what === 'play') this.beach.finish(p)

    const hour = hourOf(this.w.time)
    const job = p.job ? JOBS[p.job] : null
    const weekend = (dayOf(this.w.time) - 1) % 7 >= 5 && !(job?.critical ?? false)
    const working = job && !weekend && hour >= job.from && hour < job.to
    const late = job ? Math.max(23, job.to) : 23
    const bed = hour < 6 || hour >= (this.city.isAdult(p) ? late : 21)
    if (p.doing.what === 'sleep' && !bed) this.wardrobe.dress(p, job && !weekend ? 'work' : 'free')

    const lieIn = Math.floor(this.city.random() * (job && job.from < 9 ? 45 : 100))

    if (p.health < 40 && hour >= 8 && hour < 17 && p.doing.what !== 'heal') return this.clinic(p)
    if (p.needs.food < 55 && !(bed && p.needs.food > 15) && this.eat(p)) return
    if (bed)
      return this.start(
        p,
        'sleep',
        p.home === 'station' ? 'Asleep in the tram shelter' : 'Fast asleep',
        p.home,
        this.minutesUntil(job && job.from < 9 ? 6 : 7) + lieIn,
      )
    if (working) return this.start(p, 'work', job.doing, job.place, Math.min(240, this.minutesUntil(job.to)))
    if (!this.city.isAdult(p) && hour >= 8 && hour < 15 && !weekend)
      return this.start(p, 'school', 'At school', 'school', this.minutesUntil(15))
    this.wander(p)
  }

  private minutesUntil(hour: number) {
    const now = this.w.time % DAY
    const then = hour * HOUR

    return Math.max(10, (then > now ? then : then + DAY) - now)
  }

  private finishShift(p: Person) {
    const job = p.job && JOBS[p.job]

    if (!job) return

    const hours = (this.w.time - p.doing.since) / HOUR
    const wage = Math.round(((job.wage * hours) / (job.to - job.from)) * this.vehicles.pace(p))

    if (
      wage > 0 &&
      !this.city.transfer(job.payer, bankOf(p.id), wage, `${job.title} wages`) &&
      p.kind !== 'npc' &&
      this.city.random() < 0.1
    )
      this.city.remember(
        p,
        'My wages didn’t come. There wasn’t enough money to pay me.',
        6,
        [],
        'A job is only as good as the purse behind it.',
      )
  }

  private clinic(p: Person) {
    this.start(p, 'heal', 'Being looked after at the clinic', 'clinic', 180)
    if (!this.city.pay(this.payerFor(p), 'city', PRICES.clinic, 'clinic visit'))
      this.city.transfer('city', 'shop:grocer', 5, 'clinic supplies')
    p.health = clamp(p.health + 22, 0, 100)
    p.needs.food = clamp(p.needs.food + 20, 0, 100)
    this.city.remember(
      p,
      'I ended up at the clinic, feeling awful.',
      6,
      ['lena'],
      'I have to look after myself before I fall over.',
    )
  }

  /** Children eat with money from whoever looks after them. */
  payerFor(p: Person) {
    const g = p.guardian ? this.w.people[p.guardian] : null

    return g?.alive && !this.city.isAdult(p) ? g.id : p.id
  }

  /** Whoever looks after a baby pays for the milk. The city covers it if they can't. */
  feedBaby(p: Person) {
    const payer = this.payerFor(p)

    if (payer === p.id || !this.city.pay(payer, 'shop:grocer', PRICES.grocer, 'milk'))
      this.city.transfer('city', 'shop:grocer', AID_COST, 'milk for a baby')
    p.needs.food = clamp(p.needs.food + 48, 0, 100)
  }

  private eat(p: Person): boolean {
    const payer = this.payerFor(p)
    const money = this.city.moneyOf(payer)
    const hour = hourOf(this.w.time)

    if (
      !this.city.isAdult(p) &&
      payer === p.id &&
      !p.alone &&
      this.city.transfer('city', 'shop:grocer', PRICES.grocer, 'meals at the children’s home')
    ) {
      this.start(p, 'eat', 'Eating with the others at the children’s home', p.home, 40)
      p.needs.food = clamp(p.needs.food + 48, 0, 100)

      return true
    }

    const shop = hour >= 7 && hour < 15 && this.city.random() < 0.8 ? 'bakery' : 'grocer'

    if (money >= PRICES[shop] && this.city.pay(payer, `shop:${shop}`, PRICES[shop], 'food')) {
      const home = this.city.random() < 0.6 || this.weather.appeal() < 0.7

      this.start(p, 'eat', home ? 'Having something to eat' : 'Eating in the square', home ? p.home : 'square', 40)
      p.needs.food = clamp(p.needs.food + 48, 0, 100)

      return true
    }

    return this.foodAid(p) || this.goHungry(p)
  }

  private foodAid(p: Person) {
    const today = dayOf(this.w.time)
    const hour = hourOf(this.w.time)

    if (
      (p.alone && this.city.ageOf(p) < 13) ||
      p.aidDay === today ||
      hour < 9 ||
      hour >= 18 ||
      !this.city.transfer('city', 'shop:grocer', AID_COST, 'food aid')
    )
      return false
    p.aidDay = today
    this.start(p, 'eat', 'Queuing for food aid', 'hall', 60)
    p.needs.food = clamp(p.needs.food + 40, 0, 100)
    if (this.city.random() < 0.4)
      this.city.remember(
        p,
        'I queued at City Hall for food aid again.',
        5,
        [],
        'Being poor in this city is a full-time job.',
      )

    return true
  }

  private goHungry(p: Person) {
    if (p.needs.food < 25 && !p.waiting.some((t) => t.type === 'hungry_and_broke') && this.city.random() < 0.15)
      this.give(p, { type: 'hungry_and_broke' })

    return false
  }

  private wander(p: Person) {
    const adult = this.city.isAdult(p)
    const home = {
      place: p.home,
      text: p.needs.rest < 40 ? 'Putting their feet up at home' : (this.homes.things.pastime(p) ?? 'Pottering about at home'),
      pull: () => 1.6 + (100 - p.needs.rest) / 30,
    }

    const beach = { place: 'beach' as const, text: 'Strolling along the beach', pull: () => this.beach.pull(p) }
    const leisure = LEISURE.filter((l) => adult || (l.place !== 'bar' && l.place !== 'chapel'))
    const list = [...leisure, beach, home]
    const weather = this.weather.now
    const pulls = list.map((l) => l.pull(p, weather) * (l !== beach && isOutdoors(l.place) ? this.weather.appeal() : 1))
    let roll = this.city.random() * pulls.reduce((a, b) => a + b, 0)
    const to = list[pulls.findIndex((pull) => pull > 0 && (roll -= pull) <= 0)] ?? home

    if (to === beach && this.beach.wander(p)) return

    this.start(
      p,
      to === home && p.needs.rest < 40 ? 'rest' : to.place === 'chapel' ? 'pray' : 'idle',
      to.text,
      to.place,
      50 + Math.floor(this.city.random() * 60),
    )
    if (to.place === 'bar' && this.city.moneyOf(p.id) > 80)
      this.city.pay(p.id, 'shop:bar', PRICES.bar, 'a drink and a bite')
  }

  private hourly() {
    this.weather.hourly()
    this.vehicles.hourly()
    if (hourOf(this.w.time) === 12) this.standing.daily()

    // Shops restock, pay their own upkeep, and share what's left with whoever runs them.
    if (hourOf(this.w.time) !== 21) return

    for (const [shop, job] of [
      ['shop:bakery', 'baker'],
      ['shop:grocer', 'grocer'],
      ['shop:bar', 'barkeep'],
    ] as const) {
      const spare = this.city.balance(shop) - 900

      if (spare <= 20) continue

      const owner = this.city.living().find((p) => p.job === job)

      this.city.transfer(shop, 'city', Math.ceil(spare * 0.6), 'business tax')
      if (owner) this.city.transfer(shop, bankOf(owner.id), Math.floor(spare * 0.3), 'shop profit')
    }
  }

  private daily() {
    const day = dayOf(this.w.time)

    this.levy()

    for (const p of this.city.living()) {
      this.birthday(p)
      this.withdraw(p)
      this.fending.daily(p)
      if (p.alive) this.oldAge(p)
    }

    if (day % RENT_DAYS === 1 && day > 1) {
      this.homes.rentDay()
      this.vehicles.weekly()
    }

    if (day % 10 === 0) this.debts()

    for (const p of this.city.living())
      if (
        !this.city.isAdult(p) &&
        !p.guardian &&
        !p.alone &&
        !this.city.living().some((o) => o.waiting.some((t) => t.type === 'orphan' && t.child === p.id))
      )
        this.findGuardian(p, [])

    this.vacancies()
    if (day % 48 === 24) this.election()
  }

  /** People like to have a little cash on them. */
  private withdraw(p: Person) {
    const want = 40 - this.city.balance(cashOf(p.id))

    if (this.city.isAdult(p) && want > 0)
      this.city.transfer(
        bankOf(p.id),
        cashOf(p.id),
        Math.min(want, this.city.balance(bankOf(p.id))),
        'cash from the bank',
      )
  }

  private levy() {
    const short = TREASURY_TARGET - this.city.balance('city')
    const before = this.w.levy

    this.w.levy = clamp(this.w.levy + clamp(short / 400000, -0.004, 0.004), 0.002, 0.08)

    for (const p of this.city.living()) {
      const due = Math.floor((this.city.balance(bankOf(p.id)) - 400) * this.w.levy)

      if (due > 0) this.city.transfer(bankOf(p.id), 'city', due, 'city tax')
    }

    if (before < 0.04 && this.w.levy >= 0.04)
      this.city.tell(
        'news',
        [],
        'Taxes are going up',
        'The council says the city’s purse is running low. Nobody at the market is pleased.',
        3,
      )
  }

  private debts() {
    for (const d of this.w.debts) {
      const lender = this.w.people[d.to]
      const borrower = this.w.people[d.from]

      if (!lender?.alive || !borrower?.alive || this.w.time - d.at < 14 * DAY) continue
      warm(lender, borrower.id, -4)
      this.city.remember(
        lender,
        `${borrower.name} still hasn’t paid back the ${d.amount} I lent.`,
        6,
        [borrower.id],
        `${borrower.name} means well, but money goes in and never comes out.`,
      )
      this.city.remember(
        borrower,
        `I still owe ${lender.name} ${d.amount}, and we both know it.`,
        5,
        [lender.id],
        'Every day I don’t pay makes the next hello harder.',
      )
    }
  }

  private birthday(p: Person) {
    const before = Math.floor((this.w.time - DAY - p.born) / YEAR)
    const age = this.city.ageOf(p)

    if (age === before) return
    this.city.remember(p, `I turned ${age}.`, 4)

    if (age === 18) {
      p.guardian = null
      p.alone = null
      if (p.job === 'helper') p.job = null
      if (p.home === 'station') this.homes.lodge(p)
      this.city.remember(
        p,
        'I’m eighteen. Everything from here is up to me.',
        9,
        [],
        'Nobody is going to do this for me any more.',
      )
      this.city.tell(
        'change',
        [p.id],
        `${p.name} is eighteen`,
        `${p.name} is an adult now, with their own money to earn and their own mistakes to make.`,
        4,
      )
    }
  }

  private oldAge(p: Person) {
    const age = this.city.ageOf(p)

    if (age >= 68) p.health = Math.min(p.health, 100 - (age - 67) * 2)
    if (age > 70 && this.city.random() < 0.0018 * 1.13 ** (age - 70)) this.die(p, 'old age')
  }

  die(p: Person, why: 'hunger' | 'illness' | 'old age' | 'alone') {
    if (!p.alive) return
    p.alive = false
    p.doing = { what: 'rest', text: 'At rest', since: this.w.time, until: Number.MAX_SAFE_INTEGER }
    p.waiting = []
    p.bubble = null

    const cause = {
      hunger: 'after going without food for too long',
      illness: 'after a long illness',
      'old age': 'peacefully, in their sleep',
      alone: 'in the cold, before anyone stopped',
    }[why]

    this.city.tell(
      'news',
      [p.id],
      `${p.name} ${p.surname} has died`,
      `${p.name} was ${this.city.ageOf(p)}, and died ${cause}. Saltmere feels smaller today.`,
      5,
    )

    const close = this.city
      .living()
      .filter((o) => (o.relationships[p.id]?.closeness ?? 0) > 15)
      .sort((a, b) => b.relationships[p.id]!.closeness - a.relationships[p.id]!.closeness)

    for (const o of close) {
      this.city.remember(
        o,
        `${p.name} died.`,
        10,
        [p.id],
        this.city.pick([
          `Time runs out. ${p.name} taught me that.`,
          `I’d give a lot for one more ordinary day with ${p.name}.`,
          'Say it now, while they can hear you.',
          'Everyone leaves. You love them anyway.',
          `I want to be remembered the way ${p.name} is.`,
        ]),
      )
      o.needs.calm = clamp(o.needs.calm - 40, 0, 100)
      this.spirits.move(o, -o.relationships[p.id]!.closeness / 3)
      o.nextMoment = this.w.time + 30
    }

    const child = this.city.living().find((o) => o.guardian === p.id)
    const heir =
      child ??
      close.find((o) =>
        ['son', 'daughter', 'niece', 'nephew', 'partner'].includes(p.relationships[o.id]?.label ?? ''),
      ) ??
      null

    const to = heir ? bankOf(heir.id) : 'city'

    for (const from of [bankOf(p.id), cashOf(p.id), savingsOf(p.id)])
      this.city.transfer(from, to, this.city.balance(from), heir ? `left by ${p.name}` : 'no family, left to the city')

    this.city.transfer(trustOf(p.id), 'city', this.city.balance(trustOf(p.id)), 'a trust fund nobody can claim')
    if (heir) this.city.remember(heir, `${p.name} left me everything they had.`, 8, [p.id])

    const keeper =
      heir ?? close.find((o) => this.city.isAdult(o) && (p.relationships[o.id]?.closeness ?? 0) >= 60) ?? null

    this.homes.died(p, keeper)
    this.vehicles.died(p, keeper)
    this.w.debts = this.w.debts.filter((d) => d.from !== p.id && d.to !== p.id)

    if (p.job) {
      if (p.job !== 'helper') this.w.vacancies.push({ job: p.job, since: this.w.time })
      p.job = null
    }

    if (this.w.mayor === p.id) this.w.mayor = null
    this.forgetOldest()

    for (const orphan of this.city.living().filter((o) => o.guardian === p.id)) {
      orphan.guardian = null
      this.findGuardian(orphan, [])
    }
  }

  /** Only the most recent of those who have died are kept. */
  private forgetOldest() {
    const gone = Object.values(this.w.people)
      .filter((p) => !p.alive)
      .sort((a, b) => b.doing.since - a.doing.since)

    for (const p of gone.slice(MOST_REMEMBERED)) {
      delete this.w.people[p.id]
      delete this.w.accounts[bankOf(p.id)]
      delete this.w.accounts[cashOf(p.id)]
      delete this.w.accounts[savingsOf(p.id)]
      delete this.w.accounts[trustOf(p.id)]

      for (const o of this.city.living()) {
        delete o.relationships[p.id]
        delete o.remarked?.[p.id]
      }
    }
  }

  /** Asks the adult who's closest to the child. If nobody will, the city's children's home takes them. */
  findGuardian(child: Person, refused: string[]) {
    const ask = this.city
      .living()
      .filter(
        (o) => this.city.isAdult(o) && !refused.includes(o.id) && (o.relationships[child.id]?.closeness ?? 0) > 20,
      )
      .sort((a, b) => b.relationships[child.id]!.closeness - a.relationships[child.id]!.closeness)[0]

    if (ask) return this.give(ask, { type: 'orphan', child: child.id })
    this.toChildrensHome(child, 'Nobody could take me in, so I live at the children’s home now.')
    this.city.tell(
      'trouble',
      [child.id],
      `${child.name} goes to the children’s home`,
      `Nobody could take ${child.name} in. The city will feed them and give them a bed.`,
      5,
    )
  }

  toChildrensHome(child: Person, memory: string) {
    this.homes.leave(child)
    child.home = 'hill_flats'
    child.guardian = CHILDRENS_HOME
    this.city.remember(child, memory, 10, [], 'I can only count on myself.')
    this.fending.found(child)
  }

  private vacancies() {
    // The docks and the parcel office take on anyone willing, as long as the city can pay them.
    for (const p of this.city.living())
      if (
        !p.job &&
        this.city.isAdult(p) &&
        this.city.ageOf(p) < 66 &&
        !this.w.vacancies.length &&
        this.city.balance('city') > 6000 &&
        this.city.random() < 0.25
      )
        this.hire(p, this.openWork(p))
      else if (!p.job && p.alone && this.city.ageOf(p) >= 13 && this.city.random() < 0.5) this.hire(p, 'helper')

    for (const v of [...this.w.vacancies]) {
      const seekers = this.city
        .living()
        .filter((p) => this.city.isAdult(p) && !p.job && this.city.ageOf(p) < 67)
        .sort((a, b) => this.standing.score(b) - this.standing.score(a))
      const seeker = seekers.find((p) => p.skills?.some((s) => SUITS[s].includes(v.job))) ?? seekers[0]

      if (seeker) {
        this.hire(seeker, v.job)
      } else if (this.w.time - v.since > 2 * DAY && JOBS[v.job].critical) {
        this.arrive(v.job)
      } else continue
      this.w.vacancies = this.w.vacancies.filter((x) => x !== v)
    }
  }

  /** Dock work needs a strong back. Anyone can carry parcels. */
  private openWork(p: Person): JobId {
    if (p.skills?.includes('moving')) return 'courier'

    return this.body(p).lift >= 25 && (p.skills?.includes('lifting') || p.traits.bold > 0.5) ? 'docker' : 'courier'
  }

  hire(p: Person, job: JobId) {
    p.job = job
    this.city.remember(p, `I got a job as a ${JOBS[job].title}.`, 7, [], 'Someone took a chance on me.')
    this.city.tell('work', [p.id], `${p.name} has a new job`, `${p.name} starts as a ${JOBS[job].title} tomorrow.`, 3)
  }

  private arrive(job: JobId) {
    const free = NEW_NAMES.filter(([n]) => !this.w.people[n.toLowerCase()])
    const [name, pronoun] = free.length ? this.city.pick(free) : ([`Newcomer ${this.w.nextId}`, 'they'] as const)
    const r = () => Math.round((0.2 + this.city.random() * 0.7) * 100) / 100
    const p = new PersonFactory(this.city).create(
      {
        id: name.toLowerCase().replace(/\s/g, '-'),
        name,
        surname: this.city.pick(SURNAMES),
        pronoun,
        age: 22 + Math.floor(this.city.random() * 25),
        tribe: this.city.pick(['Tidekin', 'Railborn', 'Hillward', 'Lanternfolk'] as const),
        home: this.city.pick(['mill_street', 'hill_flats'] as const),
        job,
        bank: 0,
        cash: 0,
        traits: [r(), r(), r(), r(), r(), r()],
      },
      'npc',
    )

    this.wardrobe.settle(p)
    this.w.people[p.id] = p
    this.w.accounts[bankOf(p.id)] = 0
    this.w.accounts[cashOf(p.id)] = 0
    this.homes.settleIn(p)
    this.homes.things.settle(p)
    p.place = p.home
    this.city.transfer('city', bankOf(p.id), 100, 'help settling in')
    this.city.tell(
      'news',
      [p.id],
      `${p.name} gets off the train`,
      `Saltmere needed a ${JOBS[job].title}, and ${p.name} ${p.surname} said yes.`,
      2,
    )
  }

  /** Who'd stand for mayor if the vote were today. */
  running() {
    return this.city
      .living()
      .filter((p) => this.city.ageOf(p) >= 21 && p.traits.ambition >= 0.65 && hasMind(p))
      .slice(0, 4)
  }

  /** Being found out costs votes. */
  private shame(p: Person) {
    return (this.w.secrets ?? []).filter((s) => s.owner === p.id && s.out && s.sort !== 'worry').length * 40
  }

  election() {
    const adults = this.city.living().filter((p) => this.city.isAdult(p))
    const running = this.running()

    if (running.length < 2) return

    const votes = new Map(running.map((p) => [p.id, 0]))

    for (const v of adults) {
      const best = running
        .map((c) => ({
          c,
          s:
            v === c
              ? 200
              : (v.relationships[c.id]?.closeness ?? 0) +
                c.traits.social * 25 +
                (this.standing.score(c) - 50) * 0.4 -
                this.shame(c) +
                this.city.random() * 30,
        }))
        .sort((a, b) => b.s - a.s)[0]!.c

      votes.set(best.id, votes.get(best.id)! + 1)
    }

    const [first, second] = [...votes].sort((a, b) => b[1] - a[1])
    const won = this.w.people[first![0]]!
    const lost = this.w.people[second![0]]!

    this.w.mayor = won.id
    this.city.remember(
      won,
      `I won the election against ${lost.name}.`,
      10,
      [lost.id],
      'They believed in me. Now I have to earn it.',
    )
    this.city.remember(
      lost,
      `I lost the election to ${won.name}.`,
      9,
      [won.id],
      'Being right isn’t the same as being chosen.',
    )
    warm(lost, won.id, -8)

    for (const v of adults)
      if (v !== won && v !== lost) this.city.remember(v, `${won.name} is the new mayor of Saltmere.`, 5, [won.id])

    const drew = first![1] === second![1]

    this.city.tell(
      'news',
      [won.id, lost.id],
      `${won.name} is mayor`,
      drew
        ? `${won.name} and ${lost.name} got ${first![1]} votes each, so they drew straws for it.`
        : `${won.name} beat ${lost.name} by ${first![1]} votes to ${second![1]}.`,
      5,
    )
  }
}
