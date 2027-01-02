import type { FellowList, Tie, TieAct } from '@singularity/shared'
import type pg from 'pg'
import type { Handler } from '../accounts/accountstore.ts'

/** Another handler, and what they are to whoever's looking. */
export interface Known {
  id: string
  name: string
  key: string
  tie: Tie
}

/** One row for each pair of handlers, with the smaller id first. */
export interface SavedTie {
  one: string
  other: string
  /** Who asked. After a no, it's whoever has to wait before asking again. */
  asker: string
  state: 'waiting' | 'accepted' | 'declined'
  at: number
}

export interface Listing {
  list: FellowList
  /** The start of a name, for "found". */
  search: string
  after: string
  limit: number
}

export interface FellowStore {
  /** Finds a handler by the form of their name that's unique. */
  find(me: string, key: string): Promise<Known | null>
  get(me: string, id: string): Promise<Known | null>
  /** In order of name. */
  list(me: string, listing: Listing): Promise<Known[]>
  /** How many handlers are waiting for an answer from someone, or keeping them waiting. */
  count(me: string, tie: 'asking' | 'asked'): Promise<number>
  /** Changes what two handlers are to each other. Returns false when that isn't possible from where they are now. */
  act(me: string, other: string, act: TieAct, now: number, rest: number): Promise<boolean>
}

const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a])

/** For trying the game on your own computer. */
export class FileFellows implements FellowStore {
  ties: SavedTie[] = []
  private readonly handlers: () => Handler[]
  private readonly save: () => Promise<void>

  constructor(handlers: () => Handler[], save: () => Promise<void>) {
    this.handlers = handlers
    this.save = save
  }

  async find(me: string, key: string) {
    return this.known(
      me,
      this.handlers().find((h) => h.key === key),
    )
  }

  async get(me: string, id: string) {
    return this.known(
      me,
      this.handlers().find((h) => h.id === id),
    )
  }

  async list(me: string, { list, search, after, limit }: Listing) {
    const tie = list === 'fellows' ? 'fellow' : list

    return this.handlers()
      .filter((h) => h.id !== me && h.key > after && (tie === 'found' ? h.key.startsWith(search) : this.tieOf(me, h.id) === tie))
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .slice(0, limit)
      .map((h) => this.known(me, h)!)
  }

  async count(me: string, tie: 'asking' | 'asked') {
    return this.ties.filter(
      (t) => t.state === 'waiting' && (t.one === me || t.other === me) && (t.asker === me) === (tie === 'asked'),
    ).length
  }

  async act(me: string, other: string, act: TieAct, now: number, rest: number) {
    const found = this.between(me, other)
    const [one, two] = pair(me, other)
    const put = (state: SavedTie['state'], asker: string) => {
      this.drop(found)
      this.ties.push({ one, other: two, asker, state, at: now })
    }

    if (act === 'ask') {
      if (found && (found.state !== 'declined' || (found.asker === me && found.at > now - rest))) return false

      put('waiting', me)
    } else {
      const tie = this.tieOf(me, other)

      if (tie !== (act === 'part' ? 'fellow' : act === 'takeBack' ? 'asked' : 'asking')) return false

      if (act === 'takeBack') this.drop(found)
      else put(act === 'accept' ? 'accepted' : 'declined', other)
    }

    await this.save()

    return true
  }

  private drop(tie: SavedTie | undefined) {
    this.ties = this.ties.filter((t) => t !== tie)
  }

  private between(a: string, b: string) {
    const [one, other] = pair(a, b)

    return this.ties.find((t) => t.one === one && t.other === other)
  }

  private tieOf(me: string, id: string): Tie {
    const found = this.between(me, id)

    if (!found || found.state === 'declined') return 'none'
    if (found.state === 'accepted') return 'fellow'

    return found.asker === me ? 'asked' : 'asking'
  }

  private known(me: string, h: Handler | undefined): Known | null {
    return h ? { id: h.id, name: h.name, key: h.key, tie: this.tieOf(me, h.id) } : null
  }
}

export const FELLOW_TABLES = `
create table if not exists handler_ties (one text collate "C" not null references handlers (id) on delete cascade, other text collate "C" not null references handlers (id) on delete cascade, asker text not null, state text not null, at bigint not null, primary key (one, other));
create index if not exists handler_ties_by_other on handler_ties (other);
create index if not exists handlers_by_key on handlers (key collate "C");`

const KNOWN = `select h.id, h.name, h.key, case when t.state = 'accepted' then 'fellow' when t.state = 'waiting' and t.asker = $1 then 'asked' when t.state = 'waiting' then 'asking' else 'none' end as tie`
const EVERYONE = `${KNOWN} from handlers h left join handler_ties t on t.one = least(h.id collate "C", $1) and t.other = greatest(h.id collate "C", $1)`
const TIED = `${KNOWN} from handler_ties t join handlers h on h.id = case when t.one = $1 then t.other else t.one end`
const MINE = '(t.one = $1 or t.other = $1)'
const IN_ORDER = 'order by h.key collate "C" limit $3'

const STATE = {
  fellows: "t.state = 'accepted'",
  asked: "t.state = 'waiting' and t.asker = $1",
  asking: "t.state = 'waiting' and t.asker <> $1",
} as const

/** Shares the accounts' connections. */
export class PostgresFellows implements FellowStore {
  private readonly pool: pg.Pool

  constructor(pool: pg.Pool) {
    this.pool = pool
  }

  async find(me: string, key: string) {
    const { rows } = await this.pool.query<Known>(`${EVERYONE} where h.key = $2`, [me, key])

    return rows[0] ?? null
  }

  async get(me: string, id: string) {
    const { rows } = await this.pool.query<Known>(`${EVERYONE} where h.id = $2`, [me, id])

    return rows[0] ?? null
  }

  async list(me: string, { list, search, after, limit }: Listing) {
    const { rows } =
      list === 'found'
        ? await this.pool.query<Known>(
            `${EVERYONE} where h.id <> $1 and h.key collate "C" > $2 and h.key collate "C" like $4 ${IN_ORDER}`,
            [me, after, limit, `${search.replace(/[\\%_]/g, '\\$&')}%`],
          )
        : await this.pool.query<Known>(
            `${TIED} where ${MINE} and ${STATE[list]} and h.key collate "C" > $2 ${IN_ORDER}`,
            [me, after, limit],
          )

    return rows
  }

  async count(me: string, tie: 'asking' | 'asked') {
    const { rows } = await this.pool.query<{ n: number }>(
      `select count(*)::int as n from handler_ties t where ${MINE} and ${STATE[tie]}`,
      [me],
    )

    return rows[0]!.n
  }

  /** Each change only happens from the state it expects, so two at once can't get in each other's way. */
  async act(me: string, other: string, act: TieAct, now: number, rest: number) {
    const [sql, ...more] = this.change(act, me, other, now, rest)
    const { rowCount } = await this.pool.query(sql, [...pair(me, other), ...more])

    return rowCount === 1
  }

  private change(act: TieAct, me: string, other: string, now: number, rest: number): [string, ...unknown[]] {
    switch (act) {
      case 'ask':
        return [
          `insert into handler_ties as t (one, other, asker, state, at) values ($1, $2, $3, 'waiting', $4)
          on conflict (one, other) do update set asker = $3, state = 'waiting', at = $4
          where t.state = 'declined' and (t.asker <> $3 or t.at <= $5)`,
          me,
          now,
          now - rest,
        ]
      case 'accept':
      case 'decline':
        return [
          "update handler_ties set state = $3, at = $4 where one = $1 and other = $2 and asker = $5 and state = 'waiting'",
          act === 'accept' ? 'accepted' : 'declined',
          now,
          other,
        ]
      case 'takeBack':
        return ["delete from handler_ties where one = $1 and other = $2 and asker = $3 and state = 'waiting'", me]
      case 'part':
        return [
          "update handler_ties set asker = $3, state = 'declined', at = $4 where one = $1 and other = $2 and state = 'accepted'",
          other,
          now,
        ]
    }
  }
}
