import {
  CITY_OWNER,
  HOMES,
  PLACES,
  SHARED_ROOM,
  STREETS,
  homeId,
  thingName,
  type Home,
  type HomeView,
  type LivingView,
  type PlaceId,
  type StreetId,
} from '@singularity/shared'

import { Belongings } from './belongings.ts'

import { Deeds } from './property.ts'

import { Spirits } from '../people/spirits.ts'
import { clamp, warm, type City, type Person } from '../game/world.ts'

/** What people keep back for food on rent day. */
const FOOD_MONEY = 40

/** How many weeks behind someone can be before the city asks for its keys back. */
const CITY_PATIENCE = 5

/** Where the shared rooms are. */
const LODGINGS: PlaceId = 'mill_street'

/** The landlady who was here before the city kept records. */
const FIRST_LANDLADY = { id: 'edda', place: 'harbour_row' }

const LANDLORD = { she: 'landlady', he: 'landlord', they: 'landlord' }

/** Everywhere people live: who lives there, who pays, and what happens when they can't. */
export class Homes {
  private readonly city: City
  private readonly spirits: Spirits
  readonly deeds: Deeds<Home>
  readonly things: Belongings

  constructor(city: City, spirits = new Spirits(city)) {
    this.city = city
    this.spirits = spirits
    this.things = new Belongings(city)
    this.deeds = new Deeds(
      city,
      () => this.all(),
      (h) => HOMES[h.model].price,
    )
    if (!city.state.homes) this.found()
  }

  private get w() {
    return this.city.state
  }

  all() {
    return this.w.homes ?? []
  }

  /** Opens the front doors, and gives everyone who's already in the city one of their own. */
  private found() {
    const edda = this.w.people[FIRST_LANDLADY.id]?.alive

    this.w.homes = (Object.keys(STREETS) as StreetId[]).flatMap((place) => {
      const street = STREETS[place]
      const keeps: readonly number[] = street.kept

      return street.homes.map((model, i): Home => {
        const hers = edda && place === FIRST_LANDLADY.place
        const kept = keeps.includes(i + 1)

        return {
          id: homeId(place, i + 1),
          kind: 'home',
          name: `${i + 1} ${street.name}`,
          place,
          model,
          owner: hers ? FIRST_LANDLADY.id : CITY_OWNER,
          user: null,
          rent: HOMES[model].rent,
          asking: hers || kept ? null : HOMES[model].price,
          kept,
          since: this.w.time,
        }
      })
    })

    const people = this.city.living()

    for (const p of people.sort((a, b) => Number(!!this.owned(b)) - Number(!!this.owned(a))))
      if (this.city.isAdult(p)) this.settleIn(p)
    for (const p of people) {
      const guardian = p.guardian ? this.w.people[p.guardian] : undefined

      if (guardian?.alive) this.join(p, guardian)
    }
  }

  private owned(p: Person) {
    return this.deeds.ownedBy(p.id)[0]
  }

  /** Where someone lives, or null for a shared room, the children's home or nowhere. */
  of(p: Person) {
    return p.address ? (this.deeds.find(p.address) ?? null) : null
  }

  residents(h: Home) {
    return this.city.living().filter((p) => p.address === h.id)
  }

  /** Nobody lives there and nobody has the keys. */
  empty() {
    const lived = new Set(this.city.living().map((p) => p.address))

    return this.all().filter((h) => !h.user && !lived.has(h.id))
  }

  /** The people who move when someone does: them, and the children they look after. */
  household(p: Person) {
    return [p, ...this.city.living().filter((o) => o.guardian === p.id)]
  }

  /** How good somewhere is to live for this many people. */
  comfort(h: Home | null, people: number) {
    return h ? HOMES[h.model].comfort - (people > HOMES[h.model].beds ? 1 : 0) : 0
  }

  comfortOf(p: Person) {
    const h = this.of(p)

    return this.comfort(h, h ? this.residents(h).length : 0)
  }

  /** What where they live does for someone's standing. */
  pride(p: Person) {
    const h = this.of(p)

    return !h ? -4 : (h.owner === p.id ? 4 : 0) + Math.round(this.things.cosy(p) * 2)
  }

  /** What someone pays a week, and 0 when somebody else pays for them. */
  rentOf(p: Person) {
    const h = this.of(p)

    if (h) return h.user === p.id && h.owner !== p.id ? h.rent : 0
    if (p.alone) return this.city.ageOf(p) >= 13 ? SHARED_ROOM : 0

    return this.city.isAdult(p) ? SHARED_ROOM : 0
  }

  /** Finds somewhere ordinary for a newcomer, in the part of town they asked for if there's room. */
  settleIn(p: Person) {
    const own = this.empty().find((h) => h.owner === p.id)
    const open = this.empty().filter((h) => this.deeds.owner(h) !== p)
    const near = open.filter((h) => h.place === p.home)
    const choice =
      own ??
      (near.length ? near : open).sort(
        (a, b) => Math.abs(a.rent - HOMES.flat.rent) - Math.abs(b.rent - HOMES.flat.rent),
      )[0]

    if (choice) this.moveIn(p, choice)
    else this.lodge(p)
  }

  /** Someone takes the keys, and their children come too. */
  moveIn(p: Person, h: Home) {
    const everyone = this.household(p)

    this.leave(p)
    h.user = p.id
    h.since = this.w.time
    p.movedAt = this.w.time
    for (const o of everyone) this.place(o, h.place, h.id)
    this.label(p, h)
  }

  /** Someone goes to live with whoever looks after them. */
  join(p: Person, other: Person) {
    this.leave(p)
    this.place(p, other.home, other.address ?? null)
  }

  /** A bed in a shared room, for someone who has nowhere else. */
  lodge(p: Person) {
    const everyone = this.household(p)

    this.leave(p)
    p.movedAt = this.w.time
    for (const o of everyone) this.place(o, LODGINGS, null)
  }

  /** Gives up someone's address. The keys go to another adult who lives there, or back to the owner. */
  leave(p: Person) {
    const h = this.of(p)

    p.address = null
    this.things.pack(p)

    if (!h || h.user !== p.id) return

    this.settleArrears(p, h)
    this.unlabel(p, h)
    h.user = this.residents(h).find((o) => this.city.isAdult(o))?.id ?? null
    h.since = this.w.time
  }

  private place(p: Person, place: PlaceId, address: string | null) {
    if (p.address !== address) this.things.pack(p)

    p.home = place
    p.address = address
    this.things.unpack(p)
  }

  /** What's still owed when someone hands back the keys becomes an ordinary debt. The city lets it go. */
  settleArrears(p: Person, h: Home) {
    const owner = this.deeds.owner(h)

    if (p.overdueRent && p.alive && owner)
      this.w.debts.push({
        id: this.w.nextId++,
        from: p.id,
        to: owner.id,
        amount: p.overdueRent,
        at: this.w.time,
      })
    p.overdueRent = 0
  }

  private label(p: Person, h: Home) {
    const owner = this.deeds.owner(h)

    if (!owner || owner === p) return

    for (const [a, b, label] of [
      [p, owner, LANDLORD[owner.pronoun]],
      [owner, p, 'tenant'],
    ] as const) {
      warm(a, b.id, 0)
      if (a.relationships[b.id]!.label === 'neighbour') a.relationships[b.id]!.label = label
    }
  }

  private unlabel(p: Person, h: Home) {
    const owner = this.w.people[h.owner]

    for (const r of [owner && p.relationships[owner.id], owner?.relationships[p.id]])
      if (r && [...Object.values(LANDLORD), 'tenant'].includes(r.label)) r.label = 'neighbour'
  }

  /** Buys a home with what's in the bank, in their pocket and put aside for it. */
  buy(p: Person, h: Home) {
    const before = this.deeds.owner(h)
    const tenant = h.user ? this.w.people[h.user] : undefined

    if (!this.deeds.mayBuy(p, h) || this.city.moneyOf(p.id) < h.asking!) return false
    if (tenant?.alive) {
      this.settleArrears(tenant, h)
      this.unlabel(tenant, h)
    }

    this.deeds.buy(p, h)
    if (tenant?.alive) this.label(tenant, h)
    if (before && tenant === before) h.rent = HOMES[h.model].rent

    return true
  }

  /** Passes on what someone owned, and gives up where they lived. */
  died(p: Person, heir: Person | null) {
    this.leave(p)
    this.inherit(p, heir)

    const left = this.deeds.bequeath(p.id, heir?.id ?? null)

    for (const h of left) {
      const user = h.user ? this.w.people[h.user] : undefined

      if (user) this.label(user, h)
    }

    if (!left.length || !heir) return

    const what = left.length === 1 ? left[0]!.name : `${left.length} homes`

    this.city.remember(heir, `${p.name} left me ${what}.`, 9, [p.id], 'Somebody trusted me with this.')
    this.city.tell(
      'money',
      [heir.id, p.id],
      `${heir.name} inherits ${what}`,
      `${p.name} wanted ${heir.name} to have it.`,
      4,
    )
  }

  private inherit(p: Person, heir: Person | null) {
    const best = this.things.bequeath(p, heir)[0]

    if (!heir || !best) return

    const name = thingName(best)

    this.city.remember(
      heir,
      `${p.name}’s ${name} is mine now.`,
      7,
      [p.id],
      'You can miss someone every time you walk past a piece of furniture.',
    )
  }

  /** A week's tax and a week's rent. */
  rentDay() {
    this.deeds.tax()
    for (const p of this.city.living()) this.rent(p)
  }

  private rent(p: Person) {
    const week = this.rentOf(p)

    if (!week && !p.overdueRent) return

    const h = this.of(p)
    const landlord = h && this.deeds.owner(h)
    const to = h ? this.deeds.account(h) : CITY_OWNER
    const due = week + p.overdueRent
    const about = landlord ? [landlord.id] : []

    if (this.city.pay(p.id, to, due, 'rent')) {
      if (p.overdueRent) {
        this.city.remember(p, 'I caught up on the rent at last.', 5, about, 'I can dig myself out if I keep going.')
        if (landlord) warm(landlord, p.id, 4)
      }

      p.overdueRent = 0

      return
    }

    if (p.overdueRent && this.payPart(p, to, due)) return

    p.overdueRent = Math.min(due, week * 6)
    p.needs.calm = clamp(p.needs.calm - 25, 0, 100)
    this.spirits.move(p, -10)
    this.fallBehind(p, landlord)

    if (h && !landlord && p.overdueRent >= week * CITY_PATIENCE && this.household(p).length === 1) this.evict(p, h)
  }

  private fallBehind(p: Person, landlord: Person | null) {
    const child = this.household(p)[1]

    this.city.remember(
      p,
      `I couldn’t pay the rent. I owe ${p.overdueRent} now.`,
      7,
      landlord ? [landlord.id] : [],
      'Rent day decides everything else.',
    )
    this.city.tell(
      'money',
      [p.id, ...(landlord ? [landlord.id] : [])],
      `${p.name} is behind on the rent`,
      `${p.name} owes ${p.overdueRent} handsels to ${landlord?.name ?? 'the city'}${child ? `, and there’s ${child.name} to think about` : ''}.`,
      3,
    )

    if (!landlord) return

    this.city.remember(
      landlord,
      `${p.name} didn’t pay the rent. That’s ${p.overdueRent} owed.`,
      5,
      [p.id],
      `${p.name} can’t be relied on when rent’s due.`,
    )
    warm(landlord, p.id, -5)
  }

  /** This week's rent, and as much of the arrears as they can spare. */
  private payPart(p: Person, to: string, due: number) {
    const part = Math.min(due, this.city.moneyOf(p.id) - FOOD_MONEY)

    if (part < due - p.overdueRent || !this.city.pay(p.id, to, part, 'rent and some of what’s owed')) return false
    p.overdueRent = due - part

    return true
  }

  /** Takes the keys back. They and their children go to a shared room. */
  evict(p: Person, h: Home, words = '') {
    const landlord = this.deeds.owner(h)
    const owed = p.overdueRent

    this.lodge(p)
    p.needs.calm = clamp(p.needs.calm - 30, 0, 100)
    this.spirits.move(p, -15)

    const everyone = this.household(p).filter((o) => this.city.ageOf(o) >= 3)

    for (const o of everyone)
      this.city.remember(
        o,
        everyone.length > 1
          ? `We lost ${h.name}. Everything we own fits in a few bags.`
          : `I lost ${h.name}. Everything I own fits in two bags.`,
        9,
        landlord ? [landlord.id] : [],
        'A home is only yours until somebody wants the keys.',
      )

    if (landlord) {
      warm(p, landlord.id, -25)
      this.city.remember(landlord, `I asked ${p.name} to leave ${h.name}.`, 7, [p.id], 'I did what I had to. I think.')
    }

    this.city.tell(
      'trouble',
      [p.id, ...(landlord ? [landlord.id] : [])],
      `${p.name} loses ${h.name}`,
      words ? `“${words}”` : `The locks were changed this morning. ${p.name} has a bed in a shared room now.`,
      5,
      `${p.name} owed ${owed} handsels in rent.`,
    )
  }

  /** How someone would say where they live. */
  describe(p: Person) {
    const h = this.of(p)
    const owner = h && this.deeds.owner(h)

    if (!h) return p.home === 'station' ? 'You sleep rough.' : 'You sleep in a shared room.'
    if (owner === p) return `You own ${h.name}, the ${HOMES[h.model].name} you live in.`
    if (h.user === p.id)
      return `You rent ${h.name}, a ${HOMES[h.model].name}, from ${owner?.name ?? 'the city'} for ${h.rent} a week.`

    return `You live at ${h.name} with ${this.city.nameOf(h.user ?? '')}.`
  }

  /** Where someone lives and what they own, for their page. */
  living(p: Person): LivingView {
    const h = this.of(p)
    const rent = this.rentOf(p)
    const owner = h && this.deeds.owner(h)

    return {
      home: h && { id: h.id, name: h.name, model: h.model },
      landlord: rent ? { id: owner?.id ?? null, name: owner?.name ?? 'the city' } : null,
      rent,
      overdue: p.overdueRent,
      owner: owner === p,
      with: h
        ? this.residents(h)
            .filter((o) => o !== p)
            .map((o) => o.name)
        : [],
      inside: h
        ? this.inside(h).map((o) => ({ id: o.id, name: o.name, asleep: o.doing.what === 'sleep' }))
        : [],
      lets: this.deeds
        .ownedBy(p.id)
        .filter((x) => x !== h)
        .map((x) => ({ id: x.id, name: x.name, rent: x.rent, tenant: x.user && this.city.nameOf(x.user) })),
    }
  }

  /** Whoever's in, whether they live there or they're visiting. */
  inside(h: Home) {
    return this.city.living().filter((o) => this.isIn(o, h))
  }

  /** Whether someone's in this home right now. */
  isIn({ address, home, place, doing }: Person, h: Home) {
    return doing.host ? doing.host === h.id && place === h.place : address === h.id && place === home
  }

  view(h: Home): HomeView {
    return {
      id: h.id,
      name: h.name,
      place: h.place,
      model: h.model,
      owner: { id: h.owner, name: this.deeds.owner(h)?.name ?? 'The city' },
      residents: this.residents(h).map(({ id, name }) => ({ id, name })),
      rent: h.rent,
      asking: h.asking,
      kept: h.kept,
    }
  }

  /** The address people give, or the part of town when they haven't got one. */
  addressOf(p: Person) {
    return this.of(p)?.name ?? PLACES[p.home].name
  }
}
