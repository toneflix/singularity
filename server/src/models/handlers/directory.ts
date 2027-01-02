import {
  PEOPLE_GROUPS,
  PEOPLE_PER_PAGE,
  PEOPLE_SEARCH_MAX,
  PLACES,
  agesFit,
  couldPair,
  lifeStage,
  type PeopleGroup,
  type PeoplePage,
  type PeopleQuery,
  type PlaceId,
} from '@singularity/shared'
import type { Accounts } from '../accounts/accounts.ts'
import type { Game } from '../game/game.ts'
import type { Views } from '../../views/views.ts'
import type { Person } from '../game/world.ts'

/** Splits text into plain lowercase words without accents. */
const wordsIn = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

const groupOf = (p: Person): PeopleGroup => (p.kind !== 'character' ? 'npcs' : p.handler ? 'watched' : 'unassigned')

/** Finds people by what everyone in town can see about them. */
export class Directory {
  private readonly game: Game
  private readonly views: Views
  private readonly accounts: Accounts

  constructor(game: Game, views: Views, accounts: Accounts) {
    this.game = game
    this.views = views
    this.accounts = accounts
  }

  async find(handler: string, asked: Partial<PeopleQuery>): Promise<PeoplePage> {
    const group = asked.group === 'everyone' ? asked.group : (PEOPLE_GROUPS.find((g) => g === asked.group) ?? 'watched')
    const search = typeof asked.search === 'string' ? asked.search.slice(0, PEOPLE_SEARCH_MAX) : ''

    const at = typeof asked.at === 'string' && Object.hasOwn(PLACES, asked.at) ? asked.at : null
    const fits = this.readFits(asked.fits)

    const matching = await this.matching(this.everyone(at, fits), wordsIn(search))
    const groups = Object.groupBy(matching, groupOf)
    const found = this.inOrder(group === 'everyone' ? matching : (groups[group] ?? []), handler)

    const pages = Math.max(1, Math.ceil(found.length / PEOPLE_PER_PAGE))
    const page = Math.min(pages - 1, Math.max(0, Math.trunc(Number(asked.page)) || 0))
    const shown = found.slice(page * PEOPLE_PER_PAGE, (page + 1) * PEOPLE_PER_PAGE)
    const names = await this.handlersOf(shown)

    return {
      group,
      search,
      page,
      at,
      fits,
      pages,
      counts: {
        watched: groups.watched?.length ?? 0,
        npcs: groups.npcs?.length ?? 0,
        unassigned: groups.unassigned?.length ?? 0,
      },
      people: shown.map((p) => ({ person: this.views.glance(p, handler), handler: names.get(p.handler ?? '') ?? null })),
    }
  }

  private readFits(asked: PeopleQuery['fits'] | undefined) {
    const ok = asked && typeof asked.as === 'string' && typeof asked.age === 'number' && Number.isFinite(asked.age)

    return ok ? { as: asked.as, age: asked.age } : null
  }

  /** Everyone, or only the living who are somewhere or who could be something to someone. */
  private everyone(at: PlaceId | null, fits: ReturnType<Directory['readFits']>) {
    const all = Object.values(this.game.w.people)

    if (!at && !fits) return all

    return all.filter((p) => p.alive && (!at || p.place === at) && (!fits || this.couldBe(p, fits)))
  }

  private couldBe(p: Person, { as, age }: NonNullable<PeopleQuery['fits']>) {
    const theirs = this.game.city.ageOf(p)

    return as === 'partner' ? couldPair(theirs, age) && this.views.isSingle(p) : agesFit(as, theirs, age)
  }

  /** Those with a word starting with each of the words typed. */
  private async matching(everyone: Person[], typed: string[]) {
    if (!typed.length) return everyone

    const names = await this.handlersOf(everyone)

    return everyone.filter((p) => {
      const words = wordsIn(this.describe(p, names.get(p.handler ?? '') ?? ''))

      return typed.every((t) => words.some((w) => w.startsWith(t)))
    })
  }

  private describe(p: Person, handler: string) {
    const age = this.game.city.ageOf(p)

    return [
      p.name,
      p.surname,
      handler,
      p.tribe,
      `${age}`,
      lifeStage(age),
      p.kind === 'smart_npc' ? 'smart' : '',
      ...(p.alive
        ? [this.views.occupation(p), PLACES[p.place].name, this.game.simulation.homes.addressOf(p)]
        : ['gone']),
    ].join(' ')
  }

  private handlersOf(people: Person[]) {
    return this.accounts.namesOf([...new Set(people.flatMap((p) => p.handler ?? []))])
  }

  /** The living come first, then the handler's own, then by name. */
  private inOrder(people: Person[], handler: string) {
    return people.sort(
      (a, b) =>
        Number(b.alive) - Number(a.alive) ||
        Number(b.handler === handler) - Number(a.handler === handler) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    )
  }
}
