import { CITY_OWNER, type Property } from '@singularity/shared'

import { bankOf, type City, type Person } from '../game/world.ts'

/** What an owner pays the city each week unless a kind has its own rate, as a share of the value. It doubles when
 *  nobody uses it. */
const TAX = 0.01

/** The most of one kind anyone can buy. */
const MOST_OWNED = 4

/** Who owns what. It works the same for every kind of property. */
export class Deeds<T extends Property> {
  private readonly city: City
  private readonly all: () => T[]
  private readonly valueOf: (item: T) => number
  private readonly taxOn: (item: T) => number

  constructor(city: City, all: () => T[], valueOf: (item: T) => number, taxOn: (item: T) => number = () => TAX) {
    this.city = city
    this.all = all
    this.valueOf = valueOf
    this.taxOn = taxOn
  }

  find(id: string) {
    return this.all().find((x) => x.id === id)
  }

  ownedBy(id: string) {
    return this.all().filter((x) => x.owner === id)
  }

  /** Who owns it, or null when it's the city's. */
  owner(item: T): Person | null {
    const p = this.city.state.people[item.owner]

    return p?.alive ? p : null
  }

  /** Where money for the owner goes. */
  account(item: T) {
    const owner = this.owner(item)

    return owner ? bankOf(owner.id) : CITY_OWNER
  }

  mayBuy(p: Person, item: T) {
    return (
      this.city.isAdult(p) &&
      item.asking !== null &&
      !item.kept &&
      item.owner !== p.id &&
      this.ownedBy(p.id).length < MOST_OWNED
    )
  }

  /** Takes the asking price and hands over the keys. Whoever is using it stays. */
  buy(p: Person, item: T) {
    if (!this.mayBuy(p, item) || !this.city.pay(p.id, this.account(item), item.asking!, `bought ${item.name}`))
      return false

    this.give(item, p.id)

    return true
  }

  /** The same, paid from somebody else's account. */
  buyFor(p: Person, item: T, account: string) {
    if (!this.mayBuy(p, item)) return false
    if (!this.city.transfer(account, this.account(item), item.asking!, `bought ${item.name} for ${p.name}`)) return false

    this.give(item, p.id)

    return true
  }

  /** The city takes it back and pays for it. */
  sellBack(item: T, price: number, to: string) {
    if (!this.city.transfer(CITY_OWNER, to, price, `sold ${item.name}`)) return false

    this.give(item, CITY_OWNER)

    return true
  }

  private give(item: T, owner: string) {
    item.owner = owner
    item.asking = owner === CITY_OWNER && !item.kept ? this.valueOf(item) : null
    item.since = this.city.state.time
  }

  /** Passes everything someone owned to their heir, or back to the city. */
  bequeath(from: string, heir: string | null) {
    const left = this.ownedBy(from)

    for (const item of left) this.give(item, heir ?? CITY_OWNER)

    return left
  }

  /** Collects a week of tax. Anyone who can't pay has to put a place up for sale, one at a time. */
  tax() {
    for (const item of this.all()) {
      const owner = this.owner(item)

      if (!owner) continue

      const due = Math.ceil(this.valueOf(item) * this.taxOn(item) * (item.user ? 1 : 2))

      if (this.city.pay(owner.id, CITY_OWNER, due, `tax on ${item.name}`)) continue
      if (this.ownedBy(owner.id).some((x) => x.asking !== null)) continue

      item.asking = this.valueOf(item)
      item.since = this.city.state.time
      this.city.remember(
        owner,
        `I couldn’t pay the tax on ${item.name}, so it’s up for sale.`,
        7,
        [],
        'Owning something isn’t the same as affording it.',
      )
      this.city.tell(
        'money',
        [owner.id],
        `${owner.name} has to sell ${item.name}`,
        'The tax was due, and the money wasn’t there.',
        3,
      )
    }
  }
}
