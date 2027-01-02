import {
  FELLOWS_PER_PAGE,
  FELLOW_LISTS,
  FELLOW_SEARCH_MIN,
  FELLOW_WORDS,
  HANDLER_NAME_MAX,
  REQUESTS_MAX,
  REQUEST_REST_DAYS,
  TIE_ACTS,
  asFellowsSee,
  type FellowLife,
  type FellowPage,
  type FellowQuery,
  type HandlerView,
  type TieAct,
} from '@singularity/shared'
import { keyOf, nameOf } from '../accounts/accounts.ts'
import type { FellowStore, Known } from './fellowstore.ts'
import type { Game } from '../game/game.ts'
import type { ProfileStore } from './profilestore.ts'
import { sightOf } from '../game/sight.ts'
import { Sorry } from '../../sorry.ts'
import { PAGE, type Store } from '../game/store.ts'

const REST = REQUEST_REST_DAYS * 24 * 60 * 60_000
const GONE_SHOWN = 20
const IDS_AT_ONCE = 500

const keyFrom = (x: unknown) => keyOf(nameOf(x)).slice(0, HANDLER_NAME_MAX * 2)

/** Handlers who've connected, and what they can see of each other's characters. */
export class Fellows {
  private readonly game: Game
  private readonly store: Store
  private readonly ties: FellowStore
  private readonly profiles: ProfileStore

  constructor(game: Game, store: Store, ties: FellowStore, profiles: ProfileStore) {
    this.game = game
    this.store = store
    this.ties = ties
    this.profiles = profiles
  }

  /** How many handlers are waiting for this one's answer. */
  requests(me: string) {
    return this.ties.count(me, 'asking')
  }

  /** The ids of everyone this handler is connected to. */
  async idsOf(me: string): Promise<Set<string>> {
    const ids = new Set<string>()

    for (let after = ''; ; ) {
      const page = await this.ties.list(me, { list: 'fellows', search: '', after, limit: IDS_AT_ONCE })

      for (const { id } of page) ids.add(id)
      if (page.length < IDS_AT_ONCE) return ids

      after = page.at(-1)!.key
    }
  }

  async view(me: string, id: string): Promise<HandlerView | null> {
    const known = await this.ties.get(me, id)

    return known && (await this.show([known]))[0]!
  }

  async list(me: string, asked: Partial<FellowQuery>): Promise<FellowPage> {
    const list = FELLOW_LISTS.find((l) => l === asked.list) ?? 'fellows'
    const search = typeof asked.search === 'string' ? asked.search.slice(0, HANDLER_NAME_MAX) : ''
    const after = keyFrom(asked.after)
    const start = keyFrom(search)

    const found =
      list === 'found' && start.length < FELLOW_SEARCH_MIN
        ? []
        : await this.ties.list(me, { list, search: start, after, limit: FELLOWS_PER_PAGE + 1 })
    const shown = found.slice(0, FELLOWS_PER_PAGE)

    return {
      list,
      search,
      after,
      handlers: await this.show(shown),
      next: found.length > shown.length ? shown.at(-1)!.key : null,
    }
  }

  async act(me: string, name: unknown, wanted: unknown): Promise<{ other: string; message: string; accepted: boolean }> {
    const other = await this.named(me, name)
    const act = TIE_ACTS.find((a) => a === wanted)

    if (!act) throw new Sorry('That isn’t one of the choices.')

    // Asking someone who has already asked you is the same as saying yes.
    const meant = act === 'ask' && other.tie === 'asking' ? 'accept' : act

    if (meant === 'ask' && (await this.ties.count(me, 'asked')) >= REQUESTS_MAX)
      throw new Sorry(`You can have ${REQUESTS_MAX} requests waiting at once. Take one back, or wait for an answer.`)
    if (!(await this.ties.act(me, other.id, meant, Date.now(), REST))) throw new Sorry(this.refuse(other, meant))

    return { other: other.id, message: this.say(other.name, meant), accepted: meant === 'accept' }
  }

  /** What a fellow's characters have been up to, a page at a time. */
  async life(me: string, name: unknown, from: unknown): Promise<FellowLife> {
    const fellow = await this.named(me, name)

    if (fellow.tie !== 'fellow') throw new Sorry(`You and ${fellow.name} aren’t ${FELLOW_WORDS.many}.`)

    const people = Object.values(this.game.w.people).filter((p) => p.handler === fellow.id)
    const before = Number.isSafeInteger(from) && Number(from) > 0 ? Number(from) : null
    const ids = people.map((p) => p.id)
    const events = ids.length ? await this.store.about(this.game.city, ids, before, sightOf(people, me, new Set([fellow.id]))) : []

    return {
      name: fellow.name,
      living: people.filter((p) => p.alive).map((p) => p.id),
      gone: people
        .filter((p) => !p.alive)
        .slice(-GONE_SHOWN)
        .map((p) => p.id),
      events: events.flatMap((e) => asFellowsSee(e) ?? []),
      before,
      more: events.length === PAGE,
    }
  }

  private async named(me: string, name: unknown): Promise<Known> {
    const known = await this.ties.find(me, keyFrom(name))

    if (!known) throw new Sorry('We can’t find a handler with that name.')
    if (known.id === me) throw new Sorry('That’s you.')

    return known
  }

  private async show(handlers: Known[]): Promise<HandlerView[]> {
    const pictures = await this.profiles.picturesOf(handlers.map((h) => h.id))

    return handlers.map(({ id, name, tie }) => ({
      name,
      picture: pictures.get(id) ?? null,
      tie,
      living: tie === 'fellow' ? this.game.city.living().flatMap((p) => (p.handler === id ? p.id : [])) : [],
    }))
  }

  private say(name: string, act: TieAct) {
    switch (act) {
      case 'ask':
        return `We’ve sent ${name} your ${FELLOW_WORDS.request}.`
      case 'accept':
        return `You and ${name} are ${FELLOW_WORDS.many} now.`
      case 'decline':
        return `You said no to ${name}.`
      case 'takeBack':
        return 'You’ve taken that back.'
      case 'part':
        return `You and ${name} aren’t ${FELLOW_WORDS.many} any more.`
    }
  }

  private refuse({ name, tie }: Known, act: TieAct) {
    if (act !== 'ask') return 'Something has changed since then. Have another look.'
    if (tie === 'fellow') return `You and ${name} are already ${FELLOW_WORDS.many}.`
    if (tie === 'asked') return `You’ve already asked ${name}.`

    return `You can’t send ${name} a ${FELLOW_WORDS.request} right now. Try again in a week.`
  }
}
