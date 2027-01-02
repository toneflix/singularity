import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ContentSettings, Role } from '@singularity/shared'
import pg from 'pg'
import type { Config } from '../../config.ts'
import { FELLOW_TABLES, FileFellows, PostgresFellows, type FellowStore, type SavedTie } from '../handlers/fellowstore.ts'
import { FilePlans, PostgresPlans, type PlanStore, type SavedPlans } from '../payments/planstore.ts'
import { FileProfiles, PROFILE_TABLES, PostgresProfiles, type ProfileStore, type SavedProfile } from '../handlers/profilestore.ts'
import { FileRoles, PostgresRoles, type RoleStore } from '../admin/rolestore.ts'

export interface Handler {
  id: string
  name: string
  /** The name in the form that has to be unique. */
  key: string
  /** Confirmed, or given to us by the service that runs it. */
  email: string | null
  /** Empty for people who only sign in somewhere else. */
  password: string | null
  recovery: string | null
  /** What they want to see, once they've chosen. */
  content?: ContentSettings | null
  /** A role's slug. */
  role?: string
  /** When they were suspended. */
  suspended?: number | null
  joined?: number
}

/** Someone's account somewhere else, such as Google. */
export interface Identity {
  service: string
  subject: string
}

export interface Session {
  /** A digest of the token, never the token itself. */
  token: string
  handler: string
  expires: number
}

export type Taken = 'name' | 'email' | 'identity'

export interface AccountStore {
  readonly fellows: FellowStore
  readonly roles: RoleStore
  readonly plans: PlanStore
  readonly profiles: ProfileStore
  open(): Promise<void>
  find(key: string): Promise<Handler | null>
  findByEmail(email: string): Promise<Handler | null>
  findByIdentity(identity: Identity): Promise<Handler | null>
  /** Returns what somebody else already has, or null once it's done. */
  add(handler: Handler, identity?: Identity): Promise<Taken | null>
  link(id: string, identity: Identity): Promise<void>
  unlink(id: string, service: string): Promise<void>
  /** The services someone has connected. */
  servicesOf(id: string): Promise<string[]>
  get(id: string): Promise<Handler | null>
  /** The names of these handlers, by id. */
  namesOf(ids: string[]): Promise<Map<string, string>>
  /** Gives an address to someone who doesn't have one, unless it's somebody else's. */
  giveEmail(id: string, email: string): Promise<void>
  setContent(id: string, content: ContentSettings): Promise<void>
  /** Sets a new password and signs out everywhere. */
  setPassword(id: string, password: string): Promise<void>
  /** Swaps the password and recovery code, and signs out everywhere. Returns false if the old code was already used. */
  replaceRecovery(id: string, oldRecovery: string, password: string, recovery: string): Promise<boolean>
  addSession(session: Session, now: number): Promise<void>
  /** Finds who a session belongs to and keeps it going until `expires`. */
  useSession(token: string, now: number, expires: number): Promise<Handler | null>
  dropSession(token: string): Promise<void>
  close(): Promise<void>
}

interface Saved {
  handlers: Handler[]
  sessions: Session[]
  identities: (Identity & { handler: string })[]
  ties?: SavedTie[]
  roles?: Role[]
  plans?: SavedPlans
  profiles?: SavedProfile[]
}

/** For trying the game on your own computer. */
class FileAccounts implements AccountStore {
  private readonly dir: string
  private readonly file: string
  private handlers: Handler[] = []
  private sessions: Session[] = []
  private identities: (Identity & { handler: string })[] = []
  private writing: Promise<void> = Promise.resolve()
  readonly fellows = new FileFellows(
    () => this.handlers,
    () => this.write(),
  )
  readonly roles = new FileRoles(
    () => this.handlers,
    (id) => (this.sessions = this.sessions.filter((s) => s.handler !== id)),
    () => this.write(),
  )
  readonly plans = new FilePlans(
    (ids) => this.namesOf(ids),
    () => this.write(),
  )

  readonly profiles = new FileProfiles(() => this.write())

  constructor(cfg: Config) {
    this.dir = cfg.dataDir
    this.file = join(cfg.dataDir, 'handlers.json')
  }

  async open() {
    await mkdir(this.dir, { recursive: true })
    this.roles.restore(undefined)

    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Saved

      this.handlers = saved.handlers
      this.sessions = saved.sessions
      this.identities = saved.identities ?? []
      this.fellows.ties = saved.ties ?? []
      this.roles.restore(saved.roles)
      this.plans.saved = saved.plans ?? this.plans.saved
      this.profiles.saved = saved.profiles ?? []
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
  }

  async find(key: string) {
    return this.handlers.find((h) => h.key === key) ?? null
  }

  async findByEmail(email: string) {
    return this.handlers.find((h) => h.email === email) ?? null
  }

  async findByIdentity({ service, subject }: Identity) {
    const found = this.identities.find((i) => i.service === service && i.subject === subject)

    return this.handlers.find((h) => h.id === found?.handler) ?? null
  }

  async add(handler: Handler, identity?: Identity) {
    if (this.handlers.some((h) => h.key === handler.key)) return 'name'
    if (handler.email && this.handlers.some((h) => h.email === handler.email)) return 'email'
    if (identity && (await this.findByIdentity(identity))) return 'identity'

    this.handlers.push({ ...handler, joined: Date.now() })
    if (identity) this.identities.push({ service: identity.service, subject: identity.subject, handler: handler.id })
    await this.write()

    return null
  }

  async link(id: string, { service, subject }: Identity) {
    this.identities.push({ service, subject, handler: id })
    await this.write()
  }

  async unlink(id: string, service: string) {
    this.identities = this.identities.filter((i) => i.handler !== id || i.service !== service)
    await this.write()
  }

  async servicesOf(id: string) {
    return [...new Set(this.identities.filter((i) => i.handler === id).map((i) => i.service))]
  }

  async get(id: string) {
    return this.handlers.find((h) => h.id === id) ?? null
  }

  async namesOf(ids: string[]) {
    const wanted = new Set(ids)

    return new Map(this.handlers.filter((h) => wanted.has(h.id)).map((h) => [h.id, h.name]))
  }

  async giveEmail(id: string, email: string) {
    const handler = this.handlers.find((h) => h.id === id)

    if (!handler || handler.email || this.handlers.some((h) => h.email === email)) return

    handler.email = email
    await this.write()
  }

  async setContent(id: string, content: ContentSettings) {
    const handler = this.handlers.find((h) => h.id === id)

    if (handler) handler.content = content
    await this.write()
  }

  async setPassword(id: string, password: string) {
    const handler = this.handlers.find((h) => h.id === id)

    if (handler) handler.password = password
    this.sessions = this.sessions.filter((s) => s.handler !== id)
    await this.write()
  }

  async replaceRecovery(id: string, oldRecovery: string, password: string, recovery: string) {
    const handler = this.handlers.find((h) => h.id === id && h.recovery === oldRecovery)

    if (!handler) return false

    Object.assign(handler, { password, recovery })
    this.sessions = this.sessions.filter((s) => s.handler !== id)
    await this.write()

    return true
  }

  async addSession(session: Session, now: number) {
    this.sessions = [...this.sessions.filter((s) => s.expires > now), session]
    await this.write()
  }

  async useSession(token: string, now: number, expires: number) {
    const session = this.sessions.find((s) => s.token === token && s.expires > now)

    if (!session) return null

    session.expires = expires
    await this.write()

    return this.handlers.find((h) => h.id === session.handler) ?? null
  }

  async dropSession(token: string) {
    this.sessions = this.sessions.filter((s) => s.token !== token)
    await this.write()
  }

  async close() {
    await this.writing
  }

  private write() {
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        const state = JSON.stringify({
          handlers: this.handlers,
          sessions: this.sessions,
          identities: this.identities,
          ties: this.fellows.ties,
          roles: this.roles.saved,
          plans: this.plans.saved,
          profiles: this.profiles.saved,
        } satisfies Saved)

        await writeFile(`${this.file}.new`, state, { mode: 0o600 })
        await rename(`${this.file}.new`, this.file)
      })

    return this.writing
  }
}

const TABLES = `
create table if not exists handlers (id text primary key, name text not null, key text not null constraint handlers_name_taken unique, email text constraint handlers_email_taken unique, password text, recovery text, created_at timestamptz not null default now());
create table if not exists handler_sessions (token text primary key, handler text not null references handlers (id) on delete cascade, expires bigint not null);
create table if not exists handler_identities (service text not null, subject text not null, handler text not null references handlers (id) on delete cascade, constraint handlers_identity_taken primary key (service, subject));
alter table handlers add column if not exists content jsonb;
create index if not exists handler_sessions_by_handler on handler_sessions (handler);
create index if not exists handler_sessions_by_expiry on handler_sessions (expires);`

const NAMES_AT_ONCE = 500
const COLUMNS = 'id, name, key, email, password, recovery'
const EVERYTHING = `${COLUMNS}, content, role, (extract(epoch from suspended_at) * 1000)::float8 as suspended`

const TAKEN: Record<string, Taken> = {
  handlers_name_taken: 'name',
  handlers_email_taken: 'email',
  handlers_identity_taken: 'identity',
}

/** Has its own connections, so signing in never gets caught up in saving the world. */
class PostgresAccounts implements AccountStore {
  private readonly pool: pg.Pool
  readonly fellows: FellowStore
  readonly roles: PostgresRoles
  readonly plans: PostgresPlans
  readonly profiles: PostgresProfiles

  constructor(cfg: Config) {
    this.pool = new pg.Pool({ connectionString: cfg.databaseUrl, max: 3 })
    this.fellows = new PostgresFellows(this.pool)
    this.roles = new PostgresRoles(this.pool)
    this.plans = new PostgresPlans(this.pool)
    this.profiles = new PostgresProfiles(this.pool)
    this.pool.on('error', (e) => console.error('Lost an accounts connection:', e.message))
  }

  async open() {
    await this.pool.query(TABLES)
    await this.pool.query(FELLOW_TABLES)
    await this.pool.query(PROFILE_TABLES)
    await this.roles.open()
    await this.plans.open()
  }

  find(key: string) {
    return this.one('key = $1', [key])
  }

  findByEmail(email: string) {
    return this.one('email = $1', [email])
  }

  findByIdentity({ service, subject }: Identity) {
    return this.one('id in (select handler from handler_identities where service = $1 and subject = $2)', [
      service,
      subject,
    ])
  }

  private async one(where: string, values: string[]) {
    const { rows } = await this.pool.query<Handler>(`select ${EVERYTHING} from handlers where ${where}`, values)

    return rows[0] ?? null
  }

  /** The handler and their identity are added together or not at all. */
  async add({ id, name, key, email, password, recovery }: Handler, identity?: Identity) {
    try {
      await this.pool.query(
        `with added as (insert into handlers (${COLUMNS}) values ($1, $2, $3, $4, $5, $6) returning id)
        insert into handler_identities (service, subject, handler) select $7, $8, id from added where $7::text is not null`,
        [id, name, key, email, password, recovery, identity?.service ?? null, identity?.subject ?? null],
      )

      return null
    } catch (e) {
      const taken = TAKEN[(e as pg.DatabaseError).constraint ?? '']

      if (!taken) throw e

      return taken
    }
  }

  async link(id: string, { service, subject }: Identity) {
    await this.pool.query(
      'insert into handler_identities (service, subject, handler) values ($1, $2, $3) on conflict do nothing',
      [service, subject, id],
    )
  }

  async unlink(id: string, service: string) {
    await this.pool.query('delete from handler_identities where handler = $1 and service = $2', [id, service])
  }

  async servicesOf(id: string) {
    const { rows } = await this.pool.query<{ service: string }>(
      'select distinct service from handler_identities where handler = $1',
      [id],
    )

    return rows.map((r) => r.service)
  }

  get(id: string) {
    return this.one('id = $1', [id])
  }

  async namesOf(ids: string[]) {
    const names = new Map<string, string>()

    for (let i = 0; i < ids.length; i += NAMES_AT_ONCE) {
      const { rows } = await this.pool.query<{ id: string; name: string }>(
        'select id, name from handlers where id = any($1)',
        [ids.slice(i, i + NAMES_AT_ONCE)],
      )

      for (const { id, name } of rows) names.set(id, name)
    }

    return names
  }

  async giveEmail(id: string, email: string) {
    await this.pool.query(
      'update handlers set email = $2 where id = $1 and email is null and not exists (select 1 from handlers where email = $2)',
      [id, email],
    )
  }

  async setContent(id: string, content: ContentSettings) {
    await this.pool.query('update handlers set content = $2 where id = $1', [id, content])
  }

  async setPassword(id: string, password: string) {
    await this.pool.query(
      `with gone as (delete from handler_sessions where handler = $1)
      update handlers set password = $2 where id = $1`,
      [id, password],
    )
  }

  async replaceRecovery(id: string, oldRecovery: string, password: string, recovery: string) {
    const { rowCount } = await this.pool.query(
      `with changed as (update handlers set password = $3, recovery = $4 where id = $1 and recovery = $2 returning id),
      gone as (delete from handler_sessions where handler in (select id from changed))
      select id from changed`,
      [id, oldRecovery, password, recovery],
    )

    return rowCount === 1
  }

  async addSession({ token, handler, expires }: Session, now: number) {
    await this.pool.query('delete from handler_sessions where expires <= $1', [now])
    await this.pool.query('insert into handler_sessions (token, handler, expires) values ($1, $2, $3)', [
      token,
      handler,
      expires,
    ])
  }

  async useSession(token: string, now: number, expires: number) {
    const { rows } = await this.pool.query<Handler>(
      `with used as (update handler_sessions set expires = $3 where token = $1 and expires > $2 returning handler)
      select ${EVERYTHING} from handlers where id in (select handler from used)`,
      [token, now, expires],
    )

    return rows[0] ?? null
  }

  async dropSession(token: string) {
    await this.pool.query('delete from handler_sessions where token = $1', [token])
  }

  async close() {
    await this.pool.end()
  }
}

export const openAccountStore = (cfg: Config): AccountStore =>
  cfg.databaseUrl ? new PostgresAccounts(cfg) : new FileAccounts(cfg)
