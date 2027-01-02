import { ADMIN_ROLE, HANDLER_ROLE, ROLES_MAX, type HandlerRow, type Role } from '@singularity/shared'
import type pg from 'pg'
import type { Handler } from '../accounts/accountstore.ts'

export interface HandlerSearch {
  search: string
  role: string
  suspended: boolean
  /** The name to start after, in the form that's unique. */
  after: string
  limit: number
}

/** A handler, and the form of their name that lists are sorted by. */
export type Listed = HandlerRow & { key: string }

export interface RoleStore {
  /** Built-in roles first, then by name. */
  roles(): Promise<(Role & { handlers: number })[]>
  role(slug: string): Promise<Role | null>
  /** Adds a role. Returns false if the slug is taken or there are too many. */
  add(role: Role): Promise<boolean>
  /** Changes a role that isn't built in. */
  save(role: Role): Promise<boolean>
  /** Deletes a role, unless it's built in or someone has it. */
  remove(slug: string): Promise<boolean>
  handlers(search: HandlerSearch): Promise<Listed[]>
  handler(id: string): Promise<Listed | null>
  setRole(id: string, slug: string): Promise<boolean>
  /** Keeps someone out from `at`, or lets them back in. Keeping them out signs them out everywhere. */
  suspend(id: string, at: number | null): Promise<void>
  /** How many handlers there are, how many joined since then, and how many are suspended. */
  count(since: number): Promise<{ total: number; lately: number; suspended: number }>
}

const BUILT_IN: Role[] = [
  { slug: ADMIN_ROLE, name: 'Admin', about: 'Can do everything.', permissions: [], builtIn: true },
  { slug: HANDLER_ROLE, name: 'Handler', about: 'Plays the game.', permissions: [], builtIn: true },
]

/** Added to a new world. Admins can change or delete them. */
const STARTING: Role[] = [
  {
    slug: 'manager',
    name: 'Manager',
    about: 'Looks after plans, payments and handlers.',
    permissions: [
      'overview.view',
      'handlers.view',
      'handlers.manage',
      'subscriptions.manage',
      'plans.manage',
      'payments.view',
    ],
    builtIn: false,
  },
  {
    slug: 'support',
    name: 'Support',
    about: 'Helps handlers with their accounts and payments.',
    permissions: ['overview.view', 'handlers.view', 'payments.view'],
    builtIn: false,
  },
]

const inOrder = (a: Role, b: Role) => Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name)

/** For trying the game on your own computer. */
export class FileRoles implements RoleStore {
  saved: Role[] = []
  private readonly all: () => Handler[]
  private readonly signOut: (id: string) => void
  private readonly write: () => Promise<void>

  constructor(all: () => Handler[], signOut: (id: string) => void, write: () => Promise<void>) {
    this.all = all
    this.signOut = signOut
    this.write = write
  }

  /** Puts back what was saved, or starts with the default roles. */
  restore(saved: Role[] | undefined) {
    this.saved = [...BUILT_IN, ...(saved?.filter((r) => !r.builtIn) ?? STARTING)]
  }

  async roles() {
    return [...this.saved].sort(inOrder).map((r) => ({ ...r, handlers: this.holders(r.slug) }))
  }

  async role(slug: string) {
    return this.saved.find((r) => r.slug === slug) ?? null
  }

  async add(role: Role) {
    if (this.saved.length >= ROLES_MAX || (await this.role(role.slug))) return false

    this.saved.push(role)
    await this.write()

    return true
  }

  async save(role: Role) {
    const old = await this.role(role.slug)

    if (!old || old.builtIn) return false

    Object.assign(old, role, { builtIn: false })
    await this.write()

    return true
  }

  async remove(slug: string) {
    const old = await this.role(slug)

    if (!old || old.builtIn || this.holders(slug)) return false

    this.saved = this.saved.filter((r) => r !== old)
    await this.write()

    return true
  }

  async handlers({ search, role, suspended, after, limit }: HandlerSearch) {
    return this.all()
      .filter(
        (h) =>
          h.key > after &&
          (h.key.includes(search) || !!h.email?.includes(search)) &&
          (!role || (h.role ?? HANDLER_ROLE) === role) &&
          (!suspended || !!h.suspended),
      )
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .slice(0, limit)
      .map((h) => this.row(h))
  }

  async handler(id: string) {
    const h = this.all().find((x) => x.id === id)

    return h ? this.row(h) : null
  }

  async setRole(id: string, slug: string) {
    const h = this.all().find((x) => x.id === id)

    if (!h || !(await this.role(slug))) return false

    h.role = slug
    await this.write()

    return true
  }

  async suspend(id: string, at: number | null) {
    const h = this.all().find((x) => x.id === id)

    if (!h) return

    h.suspended = at
    if (at) this.signOut(id)
    await this.write()
  }

  async count(since: number) {
    const all = this.all()

    return {
      total: all.length,
      lately: all.filter((h) => (h.joined ?? 0) >= since).length,
      suspended: all.filter((h) => h.suspended).length,
    }
  }

  private holders(slug: string) {
    return this.all().filter((h) => (h.role ?? HANDLER_ROLE) === slug).length
  }

  private row({ id, name, key, email, role, suspended, joined }: Handler): Listed {
    return { id, name, key, email, role: role ?? HANDLER_ROLE, suspended: !!suspended, joined: joined ?? null }
  }
}

export const ROLE_TABLES = `
create table if not exists handler_roles (slug text primary key, name text not null, about text not null, permissions jsonb not null, built_in boolean not null default false);
alter table handlers add column if not exists role text not null default '${HANDLER_ROLE}';
alter table handlers add column if not exists suspended_at timestamptz;
create index if not exists handlers_by_role on handlers (role);
create index if not exists handlers_by_joining on handlers (created_at);`

const ROLE = 'r.slug, r.name, r.about, r.permissions, r.built_in as "builtIn"'
const LISTED = `id, name, key, email, role, suspended_at is not null as suspended, (extract(epoch from created_at) * 1000)::float8 as joined`

/** Shares the accounts' connections. */
export class PostgresRoles implements RoleStore {
  private readonly pool: pg.Pool

  constructor(pool: pg.Pool) {
    this.pool = pool
  }

  /** Adds the built-in roles, and the default ones to a new world. */
  async open() {
    await this.pool.query(ROLE_TABLES)

    const { rowCount } = await this.pool.query('select 1 from handler_roles limit 1')

    for (const role of rowCount ? BUILT_IN : [...BUILT_IN, ...STARTING]) await this.insert(role)
  }

  async roles() {
    const { rows } = await this.pool.query<Role & { handlers: number }>(
      `select ${ROLE}, (select count(*)::int from handlers h where h.role = r.slug) as handlers from handler_roles r limit $1`,
      [ROLES_MAX],
    )

    return rows.sort(inOrder)
  }

  async role(slug: string) {
    const { rows } = await this.pool.query<Role>(`select ${ROLE} from handler_roles r where slug = $1`, [slug])

    return rows[0] ?? null
  }

  add(role: Role) {
    return this.insert(role)
  }

  private async insert({ slug, name, about, permissions, builtIn }: Role) {
    const { rowCount } = await this.pool.query(
      `insert into handler_roles (slug, name, about, permissions, built_in)
      select $1, $2, $3, $4, $5 where (select count(*) from handler_roles) < $6 on conflict do nothing`,
      [slug, name, about, JSON.stringify(permissions), builtIn, ROLES_MAX],
    )

    return rowCount === 1
  }

  async save({ slug, name, about, permissions }: Role) {
    const { rowCount } = await this.pool.query(
      'update handler_roles set name = $2, about = $3, permissions = $4 where slug = $1 and not built_in',
      [slug, name, about, JSON.stringify(permissions)],
    )

    return rowCount === 1
  }

  async remove(slug: string) {
    const { rowCount } = await this.pool.query(
      'delete from handler_roles where slug = $1 and not built_in and not exists (select 1 from handlers where role = $1)',
      [slug],
    )

    return rowCount === 1
  }

  async handlers({ search, role, suspended, after, limit }: HandlerSearch) {
    const { rows } = await this.pool.query<Listed>(
      `select ${LISTED} from handlers where key collate "C" > $1 and (key like $2 or email like $2)
      and ($3 = '' or role = $3) and (not $4 or suspended_at is not null) order by key collate "C" limit $5`,
      [after, `%${search.replace(/[\\%_]/g, '\\$&')}%`, role, suspended, limit],
    )

    return rows
  }

  async handler(id: string) {
    const { rows } = await this.pool.query<Listed>(`select ${LISTED} from handlers where id = $1`, [id])

    return rows[0] ?? null
  }

  async setRole(id: string, slug: string) {
    const { rowCount } = await this.pool.query(
      'update handlers set role = $2 where id = $1 and exists (select 1 from handler_roles where slug = $2)',
      [id, slug],
    )

    return rowCount === 1
  }

  async suspend(id: string, at: number | null) {
    await this.pool.query(
      `with gone as (delete from handler_sessions where handler = $1 and $2::float8 is not null)
      update handlers set suspended_at = to_timestamp($2::float8 / 1000) where id = $1`,
      [id, at],
    )
  }

  async count(since: number) {
    const { rows } = await this.pool.query<{ total: number; lately: number; suspended: number }>(
      `select count(*)::int as total, (count(*) filter (where created_at >= to_timestamp($1::float8 / 1000)))::int as lately,
      (count(*) filter (where suspended_at is not null))::int as suspended from handlers`,
      [since],
    )

    return rows[0]!
  }
}
