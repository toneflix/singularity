import {
  BULK_MAX,
  CURRENCIES,
  CYCLES_MAX,
  INTERVALS,
  PLANS_MAX,
  PLAN_ABOUT_MAX,
  PLAN_CHARACTERS_MAX,
  PLAN_NAME_MAX,
  PRICE_MAX,
  billingOf,
  moneyText,
  periodOf,
  type Bulk,
  type Currency,
  type Interval,
  type Plan,
  type PlanDraft,
} from '@singularity/shared'
import { tidy } from '../../services/ai/mind.ts'
import type { PlanStore } from './planstore.ts'
import { slugOf } from '../admin/roles.ts'
import { Sorry } from '../../sorry.ts'

const MONTHLY = { currency: 'USD', interval: 'month', every: 1, active: true, hidden: false } as const
const YEARLY: Bulk = { cycles: 12, discount: 20, name: '' }

/** What a new world starts with. */
const STARTING: Plan[] = [
  {
    ...MONTHLY,
    id: 'free',
    name: 'Free',
    about: 'One life to watch over.',
    price: 0,
    bulk: [],
    perks: { characters: 1, fullMind: false },
    isDefault: true,
    highlighted: false,
    sort: 0,
  },
  {
    ...MONTHLY,
    id: 'household',
    name: 'Household',
    about: 'Room for a small family.',
    price: 800,
    bulk: [YEARLY],
    perks: { characters: 3, fullMind: true },
    isDefault: false,
    highlighted: true,
    sort: 1,
  },
  {
    ...MONTHLY,
    id: 'family',
    name: 'Family',
    about: 'Room for a big one.',
    price: 1800,
    bulk: [YEARLY],
    perks: { characters: 8, fullMind: true },
    isDefault: false,
    highlighted: false,
    sort: 2,
  },
]

/** The longest someone can pay for at once, in days. */
const LONGEST = 366
const DAYS: Record<Interval, number> = { day: 1, week: 7, month: 30.5, year: 365 }

/** Checks a whole number, and explains what's wrong with it. */
function whole(value: unknown, min: number, max: number, what: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new Sorry(`${what} has to be a whole number from ${min} to ${max}.`)

  return value
}

/** The plans this world offers. Kept in memory, because the world asks about them all the time. */
export class Plans {
  private readonly store: PlanStore
  private known: Plan[] = []

  constructor(store: PlanStore) {
    this.store = store
  }

  /** Loads the plans, and adds the default ones to a new world. */
  async open() {
    await this.refresh()
    if (this.known.length) return

    for (const plan of STARTING) await this.store.save(plan)

    await this.refresh()
  }

  async refresh() {
    this.known = await this.store.plans()
  }

  get all(): readonly Plan[] {
    return this.known
  }

  /** What people can choose from. */
  get offered() {
    return this.known.filter((p) => p.active && !p.hidden)
  }

  /** What everyone has when they aren't paying. */
  get basic(): Plan {
    return this.known.find((p) => p.isDefault) ?? STARTING[0]!
  }

  find(id: unknown) {
    return this.known.find((p) => p.id === id)
  }

  /** Creates a plan, or changes the one with this id. Returns its id. */
  async save(id: unknown, draft: unknown): Promise<string> {
    const old = id === null ? undefined : this.find(id)

    if (id !== null && !old) throw new Sorry('That plan is gone.')

    const plan = { ...this.read(draft), id: old?.id ?? this.newId(draft) }

    if (old?.isDefault && !plan.isDefault) throw new Sorry('Make another plan the default one instead.')
    if (plan.isDefault && plan.price) throw new Sorry('The default plan has to be free.')
    if (plan.isDefault && (!plan.active || plan.hidden)) throw new Sorry('The default plan has to stay on offer.')
    if (!plan.isDefault && !plan.price && plan.active && !plan.hidden)
      throw new Sorry('Set a price, or hide this plan so that only admins can give it.')

    await this.store.save(plan)
    await this.refresh()

    return plan.id
  }

  /** Deletes a plan, or stops offering it when someone has had it. Returns what happened. */
  async remove(id: unknown): Promise<string> {
    const plan = this.find(id)

    if (!plan) throw new Sorry('That plan is gone.')
    if (plan.isDefault) throw new Sorry('The default plan can’t be deleted. Make another one the default first.')

    const deleted = await this.store.remove(plan.id)

    if (!deleted) await this.store.save({ ...plan, active: false })

    await this.refresh()

    return deleted
      ? `${plan.name} is deleted.`
      : `People have had ${plan.name}, so it’s no longer on offer instead of deleted. Anyone on it keeps it.`
  }

  private newId(draft: unknown) {
    const id = slugOf(tidy((draft as Partial<PlanDraft>).name, PLAN_NAME_MAX))

    if (!id) throw new Sorry('Use some letters or numbers in the name.')
    if (this.find(id)) throw new Sorry('There’s already a plan with that name.')
    if (this.known.length >= PLANS_MAX) throw new Sorry(`There can be up to ${PLANS_MAX} plans.`)

    return id
  }

  private read(draft: unknown): PlanDraft {
    const d = (draft ?? {}) as Partial<Record<keyof PlanDraft, unknown>>
    const name = tidy(d.name, PLAN_NAME_MAX)
    const interval = INTERVALS.find((i) => i === d.interval)
    const currency = typeof d.currency === 'string' && Object.hasOwn(CURRENCIES, d.currency) ? d.currency : null
    const perks = (d.perks ?? {}) as Partial<Record<keyof PlanDraft['perks'], unknown>>

    if (!name) throw new Sorry('Give the plan a name.')
    if (!interval) throw new Sorry('Choose how often people pay.')
    if (!currency) throw new Sorry('Choose a currency.')
    if (typeof d.price !== 'number' || !Number.isInteger(d.price) || d.price < 0 || d.price > PRICE_MAX)
      throw new Sorry('That price doesn’t look right.')

    const plan: PlanDraft = {
      name,
      about: tidy(d.about, PLAN_ABOUT_MAX),
      price: d.price,
      currency: currency as Currency,
      interval,
      every: whole(d.every, 1, 365, 'How often people pay'),
      bulk: this.readBulk(d.bulk),
      perks: {
        characters: whole(perks.characters, 0, PLAN_CHARACTERS_MAX, 'The number of characters'),
        fullMind: perks.fullMind === true,
      },
      isDefault: d.isDefault === true,
      active: d.active === true,
      hidden: d.hidden === true,
      highlighted: d.highlighted === true,
      sort: whole(d.sort, 0, 1000, 'The order'),
    }

    this.checkBilling(plan)

    return plan
  }

  private readBulk(given: unknown): Bulk[] {
    const all = (Array.isArray(given) ? given : []) as Partial<Record<keyof Bulk, unknown>>[]

    if (all.length > BULK_MAX) throw new Sorry(`A plan can have up to ${BULK_MAX} longer periods.`)

    const bulk = all.map((b) => ({
      cycles: whole(b?.cycles, 2, CYCLES_MAX, 'The number of periods paid at once'),
      discount: whole(b?.discount, 0, 90, 'A discount'),
      name: tidy(b?.name, PLAN_NAME_MAX),
    }))

    if (new Set(bulk.map((b) => b.cycles)).size < bulk.length)
      throw new Sorry('Two of the longer periods are the same length.')

    return bulk.sort((a, b) => a.cycles - b.cycles)
  }

  /** Checks that we could charge for every way to pay. */
  private checkBilling(plan: PlanDraft) {
    for (const { cycles, price } of billingOf(plan)) {
      const { interval, frequency } = periodOf(plan, cycles)
      const least = CURRENCIES[plan.currency]

      if (DAYS[interval] * frequency > LONGEST) throw new Sorry('People can pay for up to a year at once.')
      if (plan.price && price < least)
        throw new Sorry(`The least people can pay at once is ${moneyText(least, plan.currency)}.`)
    }
  }
}
