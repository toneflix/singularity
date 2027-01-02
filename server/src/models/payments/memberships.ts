import { endOf, type Membership, type Plan } from '@singularity/shared'
import { randomUUID } from 'node:crypto'
import type { Plans } from './plans.ts'
import type { PlanStore, Subscription } from './planstore.ts'
import { Sorry } from '../../sorry.ts'

/** What a handler's plan lets them do in the world. */
export interface Perks {
  /** How many living characters they can watch over. 0 is as many as there's room for. */
  characters(handler: string): number
  /** Whether their characters think with the better model. */
  fullMind(handler: string): boolean
}

/** For a world without plans. */
export const NO_PLANS: Perks = { characters: () => 3, fullMind: () => true }

const HANDLERS_AT_ONCE = 500

/** Who's on which plan. The one place that decides what a handler gets. */
export class Memberships implements Perks {
  private readonly plans: Plans
  private readonly store: PlanStore
  /** What the handlers we've met have running, by handler. */
  private readonly running = new Map<string, Subscription[]>()

  constructor(plans: Plans, store: PlanStore) {
    this.plans = plans
    this.store = store
  }

  /** Looks up what these handlers have. Anyone never looked up counts as being on the default plan. */
  async refresh(handlers: string[]) {
    const now = Date.now()

    for (let i = 0; i < handlers.length; i += HANDLERS_AT_ONCE) {
      const some = handlers.slice(i, i + HANDLERS_AT_ONCE)
      const found = Object.groupBy(await this.store.running(some, now), (s) => s.handler)

      for (const id of some) this.running.set(id, found[id] ?? [])
    }
  }

  /** Forgets everyone except these handlers, and looks them up again. */
  async tidy(handlers: string[]) {
    const wanted = new Set(handlers)

    for (const id of this.running.keys()) if (!wanted.has(id)) this.running.delete(id)

    await this.refresh(handlers)
  }

  of(handler: string): Membership {
    const now = Date.now()
    const all = (this.running.get(handler) ?? []).filter((s) => s.until > now)
    const current = all.find((s) => s.from === 'paid') ?? all[0]
    const plan = current && this.plans.find(current.plan)

    if (!plan) return { plan: this.plans.basic, from: 'default', cycles: 1, until: null, ending: false, late: false }

    const { from, cycles, ending, late, until, ends } = current

    return { plan, from, cycles, until: late ? until : ends, ending: ending || from === 'given', late: !!late }
  }

  characters(handler: string) {
    return this.of(handler).plan.perks.characters
  }

  fullMind(handler: string) {
    return this.of(handler).plan.perks.fullMind
  }

  /** Puts a handler on a plan without paying. More of the same plan is added to the end. */
  async give(handler: string, plan: Plan, cycles: number) {
    if (await this.store.paying(handler, Date.now()))
      throw new Sorry('They’re paying for a plan. It has to end before you can give them another one.')

    const now = Date.now()
    const old = (await this.store.running([handler], now)).find((s) => s.from === 'given' && s.plan === plan.id)

    await this.store.endGifts(handler, now)

    if (!plan.isDefault) {
      const ends = endOf(plan, old?.until ?? now, cycles)

      await this.store.keep({
        id: randomUUID(),
        handler,
        plan: plan.id,
        from: 'given',
        cycles,
        customer: '',
        ends,
        ending: true,
        late: null,
        until: ends,
        closed: false,
        at: now,
        next: null,
        deal: null,
      })
    }

    await this.refresh([handler])
  }
}
