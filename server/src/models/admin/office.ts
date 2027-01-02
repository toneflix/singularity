import {
  ADMIN_NEEDS,
  ADMIN_ROWS,
  ADMIN_SEARCH_MAX,
  CYCLES_MAX,
  LATELY_DAYS,
  type AdminAnswer,
  type AdminAsk,
  type HandlerFile,
  type HandlerQuery,
  type HandlerRow,
  type Overview,
  type Permission,
} from '@singularity/shared'
import { keyOf, nameOf } from '../accounts/accounts.ts'
import type { Cashier } from '../payments/cashier.ts'
import type { Game } from '../game/game.ts'
import type { Memberships } from '../payments/memberships.ts'
import type { Plans } from '../payments/plans.ts'
import type { PlanStore } from '../payments/planstore.ts'
import type { ProfileStore } from '../handlers/profilestore.ts'
import type { Roles } from './roles.ts'
import type { Listed, RoleStore } from './rolestore.ts'
import { Sorry } from '../../sorry.ts'

const LATELY = LATELY_DAYS * 24 * 60 * 60_000

export interface Done {
  answer: AdminAnswer
  /** Said once something has changed. */
  message?: string
  /** The handler whose role, plan or access has just changed. */
  changed?: string
  /** What everyone may do or has may have changed. */
  everyone?: boolean
  /** The handler who has to be signed out. */
  dismiss?: string
}

interface Parts {
  game: Game
  roles: Roles
  plans: Plans
  memberships: Memberships
  cashier: Cashier
  stores: { roles: RoleStore; plans: PlanStore; profiles: ProfileStore }
}

const text = (x: unknown) => (typeof x === 'string' ? x : '')

const rowOf = ({ key: _, ...row }: Listed): HandlerRow => row

/** The admin area. Checks what someone may do before doing any of it. */
export class Office {
  private readonly parts: Parts

  constructor(parts: Parts) {
    this.parts = parts
  }

  /** What a handler may do right now. */
  async allowed(me: string): Promise<Permission[]> {
    const { roles, stores } = this.parts
    const handler = await stores.roles.handler(me)

    return handler ? roles.allowed(handler.role) : []
  }

  async answer(me: string, ask: AdminAsk): Promise<Done> {
    const mine = await this.allowed(me)
    const needs = Object.hasOwn(ADMIN_NEEDS, ask?.do) ? ADMIN_NEEDS[ask.do] : []

    if (!needs.some((p) => mine.includes(p))) throw new Sorry('Your role doesn’t let you do that.')

    const { roles, plans } = this.parts

    switch (ask.do) {
      case 'overview':
        return { answer: { page: 'overview', overview: await this.overview() } }
      case 'handlers':
        return { answer: await this.handlers(ask) }
      case 'handler':
        return { answer: await this.file(me, mine, text(ask.id)) }
      case 'setRole':
        return this.setRole(me, mine, text(ask.id), text(ask.role))
      case 'suspend':
        return this.suspend(me, mine, text(ask.id), ask.on === true)
      case 'clearProfile':
        return this.clearProfile(me, mine, text(ask.id))
      case 'give':
        return this.give(me, mine, text(ask.id), text(ask.plan), ask.cycles)
      case 'roles':
        return { answer: await this.roles() }
      case 'saveRole': {
        const saved = await roles.save(mine, ask.slug, ask.draft)

        return { answer: await this.roles(saved), message: 'Saved.', everyone: true }
      }
      case 'removeRole': {
        const { name } = await roles.remove(mine, ask.slug)

        return { answer: await this.roles(), message: `${name} is deleted.` }
      }
      case 'plans':
        return { answer: await this.plans() }
      case 'savePlan': {
        const saved = await plans.save(ask.id, ask.draft)

        return { answer: await this.plans(saved), message: 'Saved.', everyone: true }
      }
      case 'removePlan': {
        const message = await plans.remove(ask.id)

        return { answer: await this.plans(), message, everyone: true }
      }
      case 'payments':
        return { answer: await this.payments(text(ask.after)) }
    }
  }

  private async overview(): Promise<Overview> {
    const { game, plans, cashier, stores } = this.parts
    const now = Date.now()
    const [handlers, counts, income] = await Promise.all([
      stores.roles.count(now - LATELY),
      stores.plans.counts(now),
      stores.plans.income(now - LATELY),
    ])
    const on = (plan: string, from: 'paid' | 'given') =>
      counts.find((c) => c.plan === plan && c.from === from)?.handlers ?? 0
    const characters = game.city.living().filter((p) => p.kind === 'character')

    return {
      handlers,
      characters: {
        living: characters.length,
        watched: characters.filter((p) => p.handler).length,
        room: game.arrivals.room(),
      },
      plans: plans.all
        .filter((p) => !p.isDefault)
        .map((p) => ({ name: p.name, paid: on(p.id, 'paid'), given: on(p.id, 'given') })),
      income,
      checkout: cashier.mode,
    }
  }

  private async handlers(asked: Partial<HandlerQuery>): Promise<AdminAnswer> {
    const { roles, stores } = this.parts
    const search = text(asked.search).slice(0, ADMIN_SEARCH_MAX)
    const role = text(asked.role)
    const suspended = asked.suspended === true
    const after = text(asked.after).slice(0, 300)
    const [found, all] = await Promise.all([
      stores.roles.handlers({
        search: keyOf(nameOf(search)),
        role,
        suspended,
        after,
        limit: ADMIN_ROWS + 1,
      }),
      roles.list(),
    ])
    const shown = found.slice(0, ADMIN_ROWS)

    return {
      page: 'handlers',
      listing: {
        search,
        role,
        suspended,
        after,
        handlers: shown.map(rowOf),
        next: found.length > shown.length ? shown.at(-1)!.key : null,
      },
      roles: all.map(({ slug, name }) => ({ slug, name })),
    }
  }

  private async file(me: string, mine: Permission[], id: string): Promise<AdminAnswer> {
    const { game, roles, plans, memberships, stores } = this.parts
    const handler = await this.found(id)
    const you = id === me

    await memberships.refresh([id])

    const over = !you && mine.includes('handlers.manage') && (await this.isWithin(mine, handler))
    const giveable = over ? await roles.giveable(mine) : []
    const file: HandlerFile = {
      handler: rowOf(handler),
      you,
      ...(await stores.profiles.get(id)),
      membership: memberships.of(id),
      characters: game.city.living().flatMap((p) => (p.handler === id ? { id: p.id, name: p.name } : [])),
      roles: giveable.map(({ slug, name }) => ({ slug, name })),
      mayManage: over,
      plans: mine.includes('subscriptions.manage')
        ? plans.all.map(({ id, name, isDefault, interval, every }) => ({ id, name, isDefault, interval, every }))
        : [],
    }

    return { page: 'handler', file }
  }

  private async setRole(me: string, mine: Permission[], id: string, slug: string): Promise<Done> {
    const { roles, stores } = this.parts
    const handler = await this.manageable(me, mine, id)
    const role = await stores.roles.role(slug)

    if (!role) throw new Sorry('That role is gone.')
    if (!roles.within(mine, role)) throw new Sorry('You can’t give a role that allows more than yours does.')

    await stores.roles.setRole(id, slug)

    return { answer: await this.file(me, mine, id), message: `${handler.name} is now: ${role.name}.`, changed: id }
  }

  private async suspend(me: string, mine: Permission[], id: string, on: boolean): Promise<Done> {
    const handler = await this.manageable(me, mine, id)

    await this.parts.stores.roles.suspend(id, on ? Date.now() : null)

    return {
      answer: await this.file(me, mine, id),
      message: on ? `${handler.name} is suspended and signed out.` : `${handler.name} can sign in again.`,
      ...(on ? { dismiss: id } : {}),
    }
  }

  private async clearProfile(me: string, mine: Permission[], id: string): Promise<Done> {
    const handler = await this.manageable(me, mine, id)

    await this.parts.stores.profiles.clear(id)

    return { answer: await this.file(me, mine, id), message: `${handler.name}’s bio and picture are gone.` }
  }

  private async give(me: string, mine: Permission[], id: string, wanted: string, cycles: unknown): Promise<Done> {
    const { memberships, plans } = this.parts
    const handler = await this.found(id)
    const plan = plans.find(wanted)

    if (!plan) throw new Sorry('That plan is gone.')
    if (typeof cycles !== 'number' || !Number.isInteger(cycles) || cycles < 1 || cycles > CYCLES_MAX)
      throw new Sorry(`Give them between 1 and ${CYCLES_MAX} periods.`)

    await memberships.give(id, plan, cycles)

    return { answer: await this.file(me, mine, id), message: `${handler.name} is on ${plan.name}.`, changed: id }
  }

  private async roles(saved: string | null = null): Promise<AdminAnswer> {
    return { page: 'roles', roles: await this.parts.roles.list(), saved }
  }

  private async plans(saved: string | null = null): Promise<AdminAnswer> {
    const { plans, stores } = this.parts
    const counts = await stores.plans.counts(Date.now())
    const on = (id: string) => counts.filter((c) => c.plan === id).reduce((n, c) => n + c.handlers, 0)

    return { page: 'plans', plans: plans.all.map((p) => ({ ...p, handlers: on(p.id) })), saved }
  }

  private async payments(after: string): Promise<AdminAnswer> {
    const [, at, id] = /^(\d{1,15}) (\S{1,80})$/.exec(after) ?? []
    const found = await this.parts.stores.plans.payments(at ? { at: Number(at), id: id! } : null, ADMIN_ROWS + 1)
    const payments = found.slice(0, ADMIN_ROWS)
    const last = payments.at(-1)

    return {
      page: 'payments',
      payments,
      after: at ? after : '',
      next: found.length > payments.length ? `${last!.at} ${last!.id}` : null,
    }
  }

  private async found(id: string): Promise<Listed> {
    const handler = await this.parts.stores.roles.handler(id)

    if (!handler) throw new Sorry('We can’t find that handler.')

    return handler
  }

  /** Someone whoever's asking may change, which is never themselves or anyone allowed more than they are. */
  private async manageable(me: string, mine: Permission[], id: string) {
    const handler = await this.found(id)

    if (id === me) throw new Sorry('You can’t do that to your own account. Ask another admin.')
    if (!(await this.isWithin(mine, handler))) throw new Sorry(`${handler.name}’s role allows more than yours does.`)

    return handler
  }

  private async isWithin(mine: Permission[], { role }: Listed) {
    const theirs = await this.parts.roles.allowed(role)

    return theirs.every((p) => mine.includes(p))
  }
}
