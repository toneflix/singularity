import { DAY, HOMES, type Home } from '@singularity/shared'

import type { Aims } from '../people/aims.ts'

import type { Homes } from './homes.ts'

import { JOBS } from '../people/jobs.ts'

import { clamp, hasMind, warm, type City, type Person } from '../game/world.ts'

/** Something someone can do about a home: theirs, one they'd like, or one they rent out. */
export interface Deal {
  step: 'move' | 'buy' | 'invest' | 'sell' | 'keep' | 'set_rent' | 'evict' | 'let_off'
  home: string
  /** The price or rent they had in mind, so nothing changes between choosing and doing. */
  amount: number
}

type Add = (deal: Deal, label: string, pull: number) => void

/** How long people stay put, and how long a rent stands, before anyone thinks about changing it. */
const SETTLED = 21 * DAY

/** Days an empty place waits before the owner drops the rent. */
const TOO_LONG_EMPTY = 7 * DAY

/** What people keep back after buying somewhere. */
const KEEP_BACK = 150

/** How many weeks behind a tenant is before their landlord can ask them to leave. */
const PATIENCE = 3

/** The council lets owners ask for this share of the usual rent, and no more. */
const RENT_LIMITS = { least: 0.6, most: 1.5 }

const LINES: Record<Deal['step'], string[]> = {
  move: ['I’ll take it. When can I have the keys?', 'It’s got a window that opens. That’ll do me.'],
  buy: ['I’ve never owned a door before.', 'It’s mine. Nobody can put the rent up on me now.'],
  invest: ['I’m not going to live in it. I’m going to rent it out.', 'Money sleeps in a bank. It works in a building.'],
  sell: ['It’s time somebody else had it.', 'If the price is right, it’s yours.'],
  keep: ['I’ve changed my mind. I’m not selling.'],
  set_rent: ['Everything’s gone up. I’m sorry, but so has this.', 'It’s still a fair price.'],
  evict: ['I’ve waited as long as I can. I need the keys.', 'I’m not a charity. You’ll have to go.'],
  let_off: ['Forget what you owe. Start again from this week.', 'We’ll call it even. Don’t tell the others.'],
}

/** The choices people make about homes, and what comes of them. */
export class Housing {
  private readonly city: City
  private readonly homes: Homes
  private readonly aims: Aims

  constructor(city: City, homes: Homes, aims: Aims) {
    this.city = city
    this.homes = homes
    this.aims = aims
  }

  private get w() {
    return this.city.state
  }

  private funds(p: Person) {
    return this.city.moneyOf(p.id) + this.aims.savedFor(p, 'home')
  }

  lines(deal: Deal) {
    return LINES[deal.step]
  }

  options(p: Person, add: Add) {
    if (!p.overdueRent) {
      this.moving(p, add)
      this.buying(p, add)
    }

    this.owning(p, add)
  }

  private canAfford(p: Person, rent: number) {
    const money = this.city.moneyOf(p.id)
    const wages = p.job ? JOBS[p.job].wage * 5 : 0
    const rents = this.homes.deeds.ownedBy(p.id).reduce((sum, h) => sum + (h.user && h.user !== p.id ? h.rent : 0), 0)

    return money >= rent + 40 && (wages + rents >= rent * 3 || money >= rent * 10)
  }

  /** How much better a place would suit someone than where they are. */
  private better(p: Person, h: Home) {
    return this.homes.comfort(h, this.homes.household(p).length) - this.homes.comfortOf(p)
  }

  private settled(p: Person) {
    return !!this.homes.of(p) && this.w.time - (p.movedAt ?? -SETTLED) < SETTLED
  }

  private moving(p: Person, add: Add) {
    if (this.settled(p)) return

    const now = this.homes.of(p)
    const paying = this.homes.rentOf(p)
    const pulls = this.homes
      .empty()
      .filter((h) => h.id !== now?.id)
      .map((h) => {
        const rent = h.owner === p.id ? 0 : h.rent
        const pinched = this.city.moneyOf(p.id) < paying * 1.5 ? 1 : 0.3

        return { h, rent, pull: this.better(p, h) * 0.9 + ((paying - rent) / 50) * pinched - 1.3 }
      })
      .filter(({ rent }) => !rent || this.canAfford(p, rent))
      .sort((a, b) => b.pull - a.pull)

    const best = pulls[0]

    if (!best || best.pull < -0.6 || (now?.owner === p.id && best.rent)) return

    const { h, rent, pull } = best
    const from = this.homes.deeds.owner(h)?.name ?? 'the city'

    add(
      { step: 'move', home: h.id, amount: rent },
      rent
        ? `Rent ${h.name} from ${from}, a ${HOMES[h.model].name}, for ${rent} a week${paying ? ` (you pay ${paying} now)` : ''}`
        : `Move into ${h.name}, the ${HOMES[h.model].name} you own`,
      pull,
    )
  }

  private buying(p: Person, add: Add) {
    const { deeds } = this.homes
    const funds = this.funds(p) - KEEP_BACK
    const now = this.homes.of(p)
    const hasOwn = now?.owner === p.id
    const empty = new Set(this.homes.empty().map((h) => h.id))
    const within = this.homes.all().filter((h) => deeds.mayBuy(p, h) && h.asking! <= funds)

    if (!hasOwn) {
      const best = within
        .filter((h) => h.id === now?.id || empty.has(h.id))
        .map((h) => ({ h, gain: h.id === now?.id ? 0.5 : this.better(p, h) }))
        .filter(({ gain }) => gain >= 0)
        .sort((a, b) => b.gain - a.gain || a.h.asking! - b.h.asking!)[0]

      if (best)
        add(
          { step: 'buy', home: best.h.id, amount: best.h.asking! },
          best.h.id === now?.id
            ? `Buy ${best.h.name}, where you live, for ${best.h.asking} handsels`
            : `Buy ${best.h.name}, a ${HOMES[best.h.model].name}, for ${best.h.asking} handsels and live there`,
          0.6 + p.traits.ambition + best.gain * 0.5 + (p.aim?.kind === 'home' ? 2 : 0),
        )

      return
    }

    const yielding = within
      .filter((h) => h.asking! <= this.city.moneyOf(p.id) - KEEP_BACK)
      .sort((a, b) => Number(!!b.user) - Number(!!a.user) || a.asking! - b.asking!)[0]

    if (yielding)
      add(
        { step: 'invest', home: yielding.id, amount: yielding.asking! },
        `Buy ${yielding.name}, a ${HOMES[yielding.model].name}, for ${yielding.asking} handsels and rent it out`,
        p.traits.ambition * 2.4 - 1.4,
      )
  }

  /** What a landlord weighs up. Only the most pressing thing for each of their homes. */
  private owning(p: Person, add: Add) {
    for (const h of this.homes.deeds.ownedBy(p.id).slice(0, 8)) {
      const tenant = h.user && h.user !== p.id ? this.w.people[h.user] : undefined

      if (tenant?.alive && tenant.overdueRent >= h.rent * PATIENCE) {
        this.behind(p, h, tenant, add)

        return
      }
    }

    const broke = this.city.moneyOf(p.id) < 60 || p.overdueRent > 0
    const mine = this.homes.deeds.ownedBy(p.id)
    const spare = mine.find((h) => h.user !== p.id && h.asking === null) ?? mine.find((h) => h.asking === null)

    if (broke && spare && !mine.some((h) => h.asking !== null)) {
      const price = HOMES[spare.model].price

      add(
        { step: 'sell', home: spare.id, amount: price },
        `Put ${spare.name} up for sale for ${price} handsels`,
        spare.user === p.id ? 0.2 : 1.2,
      )
    }

    const listed = mine.find((h) => h.asking !== null)

    if (listed && !broke && this.city.moneyOf(p.id) > 400)
      add({ step: 'keep', home: listed.id, amount: 0 }, `Take ${listed.name} off the market`, 0.6)

    this.rents(p, mine, add)
  }

  private behind(p: Person, h: Home, tenant: Person, add: Add) {
    const weeks = Math.floor(tenant.overdueRent / h.rent)
    const closeness = p.relationships[tenant.id]?.closeness ?? 0
    const children = this.homes.household(tenant).length - 1

    add(
      { step: 'evict', home: h.id, amount: tenant.overdueRent },
      `Tell ${tenant.name} to leave ${h.name}. They’re ${weeks} weeks behind${children ? ', and there are children' : ''}`,
      0.9 + weeks * 0.25 - p.traits.kind * 2 - closeness / 40 - children * 0.8,
    )
    add(
      { step: 'let_off', home: h.id, amount: tenant.overdueRent },
      `Let ${tenant.name} off the ${tenant.overdueRent} they owe in rent`,
      p.traits.kind * 2.2 + closeness / 40 + children * 0.5 - 1.9,
    )
  }

  private rents(p: Person, mine: Home[], add: Add) {
    const { time } = this.w
    const stale = mine.find((h) => !h.user && time - h.since > TOO_LONG_EMPTY && h.rent > this.least(h))

    if (stale) {
      const rent = Math.max(this.least(stale), Math.round(stale.rent * 0.9))

      add(
        { step: 'set_rent', home: stale.id, amount: rent },
        `Drop the rent on ${stale.name} from ${stale.rent} to ${rent}, so somebody takes it`,
        1,
      )
    }

    const old = mine.find((h) => h.user && h.user !== p.id && time - h.since > SETTLED && h.rent < this.most(h))

    if (!old) return

    const rent = Math.min(this.most(old), Math.round(old.rent * 1.1))

    add(
      { step: 'set_rent', home: old.id, amount: rent },
      `Put ${this.city.nameOf(old.user!)}’s rent up from ${old.rent} to ${rent} a week`,
      p.traits.ambition * 1.6 - p.traits.kind * 1.8 - (p.relationships[old.user!]?.closeness ?? 0) / 50,
    )
  }

  private least(h: Home) {
    return Math.round(HOMES[h.model].rent * RENT_LIMITS.least)
  }

  private most(h: Home) {
    return Math.round(HOMES[h.model].rent * RENT_LIMITS.most)
  }

  /** Checks a deal still stands, then does it. */
  settle(p: Person, deal: Deal, words: string): boolean {
    const h = this.homes.deeds.find(deal.home)

    if (!h || !this.city.isAdult(p)) return false

    switch (deal.step) {
      case 'move':
        return this.move(p, h, deal.amount, words)
      case 'buy':
      case 'invest':
        return this.buy(p, h, deal, words)
      default:
        return h.owner === p.id && this.manage(p, h, deal, words)
    }
  }

  private move(p: Person, h: Home, rent: number, words: string) {
    const mine = h.owner === p.id

    if (p.overdueRent || !this.homes.empty().includes(h) || (mine ? 0 : h.rent) !== rent) return false
    if (!mine && !this.canAfford(p, rent)) return false

    const before = this.homes.of(p)

    this.homes.moveIn(p, h)
    this.arrived(p, h)
    this.city.tell(
      'change',
      [p.id, ...(!mine && this.homes.deeds.owner(h) ? [h.owner] : [])],
      `${p.name} moves to ${h.name}`,
      words ? `“${words}”` : `${before ? `Goodbye, ${before.name}.` : 'No more shared room.'} One van, four trips.`,
      3,
    )

    return true
  }

  /** What a new front door does for everyone who walks through it. */
  private arrived(p: Person, h: Home) {
    for (const o of this.homes.household(p)) {
      o.needs.calm = clamp(o.needs.calm + 15, 0, 100)
      if (this.city.ageOf(o) >= 3)
        this.city.remember(
          o,
          `${o === p ? 'I' : 'We'} live at ${h.name} now.`,
          6,
          [],
          'A new door can change everything behind it.',
        )
    }
  }

  private buy(p: Person, h: Home, { step, amount }: Deal, words: string) {
    const living = step === 'buy'
    const seller = this.homes.deeds.owner(h)

    if (h.asking !== amount || !this.homes.deeds.mayBuy(p, h) || this.funds(p) < amount) return false
    if (living && h.user !== p.id && !this.homes.empty().includes(h)) return false

    if (living) this.aims.release(p, 'home')

    if (!this.homes.buy(p, h)) return false

    if (living && p.address !== h.id) this.homes.moveIn(p, h)
    if (living) this.arrived(p, h)
    p.needs.calm = clamp(p.needs.calm + 20, 0, 100)
    this.city.remember(
      p,
      `I bought ${h.name} for ${amount}.`,
      9,
      seller ? [seller.id] : [],
      living ? 'I’ve got a door nobody can close on me.' : 'Other people’s rent can pay for my old age.',
    )
    if (seller) this.city.remember(seller, `I sold ${h.name} to ${p.name} for ${amount}.`, 7, [p.id])
    this.tellTenant(p, h)
    this.city.tell(
      'money',
      [p.id, ...(seller ? [seller.id] : [])],
      `${p.name} buys ${h.name}`,
      words ? `“${words}”` : `${amount.toLocaleString('en')} handsels, and a key that’s ${p.name}’s to keep.`,
      hasMind(p) ? 5 : 3,
    )

    return true
  }

  private tellTenant(p: Person, h: Home) {
    const tenant = h.user && h.user !== p.id ? this.w.people[h.user] : undefined

    if (tenant?.alive)
      this.city.remember(tenant, `A letter came. ${p.name} owns ${h.name} now, and I pay them the rent.`, 6, [p.id])
  }

  private manage(p: Person, h: Home, { step, amount }: Deal, words: string): boolean {
    const tenant = h.user && h.user !== p.id ? this.w.people[h.user] : undefined

    switch (step) {
      case 'sell':
        if (h.asking !== null) return false
        h.asking = amount
        this.city.remember(p, `I put ${h.name} up for sale.`, 6, [], 'You can’t keep everything.')
        this.city.tell(
          'money',
          [p.id],
          `${p.name} puts ${h.name} up for sale`,
          words ? `“${words}”` : `${amount.toLocaleString('en')} handsels, or close to it.`,
          3,
        )

        return true
      case 'keep':
        h.asking = null

        return true
      case 'set_rent':
        return this.setRent(p, h, tenant, amount, words)
      case 'evict':
        if (!tenant?.alive || tenant.overdueRent < h.rent * PATIENCE) return false
        this.homes.evict(tenant, h, words)

        return true
      case 'let_off':
        if (!tenant?.alive || !tenant.overdueRent) return false
        this.letOff(p, tenant, words)

        return true
      default:
        return false
    }
  }

  private setRent(p: Person, h: Home, tenant: Person | undefined, rent: number, words: string) {
    if (rent < this.least(h) || rent > this.most(h) || rent === h.rent) return false

    const before = h.rent

    h.rent = rent
    h.since = this.w.time
    if (!tenant?.alive) return true

    warm(tenant, p.id, rent > before ? -8 : 10)
    this.city.remember(
      tenant,
      `${p.name} put my rent ${rent > before ? 'up' : 'down'} from ${before} to ${rent}.`,
      6,
      [p.id],
      rent > before ? 'Whoever owns the walls makes the rules.' : 'Some people know when enough is enough.',
    )
    this.city.tell(
      'money',
      [p.id, tenant.id],
      `${p.name} puts ${tenant.name}’s rent ${rent > before ? 'up' : 'down'}`,
      words ? `“${words}”` : `It was ${before} a week. Now it’s ${rent}.`,
      3,
    )

    return true
  }

  private letOff(p: Person, tenant: Person, words: string) {
    const owed = tenant.overdueRent

    tenant.overdueRent = 0
    tenant.needs.calm = clamp(tenant.needs.calm + 30, 0, 100)
    warm(tenant, p.id, 25)
    this.city.remember(
      tenant,
      `${p.name} let me off the ${owed} I owed in rent.`,
      8,
      [p.id],
      'I won’t forget who gave me room to breathe.',
    )
    this.city.remember(p, `I let ${tenant.name} off ${owed} in rent.`, 6, [tenant.id], 'It’s only money. Mostly.')
    this.city.tell(
      'money',
      [p.id, tenant.id],
      `${p.name} lets ${tenant.name} off the rent`,
      words ? `“${words}”` : `${owed} handsels, gone with a handshake.`,
      4,
    )
  }
}
