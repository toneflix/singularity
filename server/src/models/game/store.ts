import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { asFellowsSee, type StoryEvent } from '@singularity/shared'
import pg from 'pg'
import type { Config } from '../../config.ts'
import { canSee, type Sight } from './sight.ts'
import type { City, World } from './world.ts'

export interface Store {
  /** Waits until this server is the only one running the world. */
  take(): Promise<void>
  load(): Promise<World | null>
  save(city: City): Promise<void>
  older(city: City, before: number, sight: Sight): Promise<StoryEvent[]>
  /** What any of these people did that a fellow can see, oldest first. */
  about(city: City, who: string[], before: number | null, sight: Sight): Promise<StoryEvent[]>
  close(): Promise<void>
}

/** The most events in one page. */
export const PAGE = 60
/** For trying the game on your own computer. */
class FileStore implements Store {
  private readonly file: string
  private readonly dir: string
  constructor(cfg: Config) {
    this.dir = cfg.dataDir
    this.file = join(cfg.dataDir, `${cfg.worldId.replace(/[^\w-]/g, '_')}.json`)
  }

  async take() {
    await mkdir(this.dir, { recursive: true })
  }

  async load() {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as World
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw e
    }
  }

  async save(city: City) {
    city.takeOutbox()
    await writeFile(`${this.file}.new`, JSON.stringify(city.state))
    await rename(`${this.file}.new`, this.file)
  }

  async older(city: City, before: number, sight: Sight) {
    return city.state.events.filter((e) => e.id < before && canSee(e, sight)).slice(-PAGE)
  }

  async about(city: City, who: string[], before: number | null, sight: Sight) {
    return city.state.events
      .filter((e) => (!before || e.id < before) && asFellowsSee(e) && canSee(e, sight) && e.who.some((id) => who.includes(id)))
      .slice(-PAGE)
  }

  async close() {}
}

const TABLES = `
create table if not exists worlds (id text primary key, state jsonb not null, saved_at timestamptz not null default now());
create table if not exists events (world text not null, id bigint not null, at double precision not null, body jsonb not null, primary key (world, id));
create index if not exists events_by_who on events using gin ((body->'who'));
create table if not exists ledger (world text not null, id bigint not null, at double precision not null, from_account text not null, to_account text not null, amount bigint not null check (amount > 0), reason text not null, primary key (world, id));`

class PostgresStore implements Store {
  private client: pg.Client | null = null
  private readonly cfg: Config
  private closing = false
  constructor(cfg: Config) {
    this.cfg = cfg
  }

  private get db() {
    if (!this.client) throw new Error('Not connected to the database.')

    return this.client
  }

  async take() {
    const client = new pg.Client({ connectionString: this.cfg.databaseUrl })

    client.on('error', (e) => this.lost(e))
    client.on('end', () => this.lost(new Error('connection closed')))
    await client.connect()
    this.client = client

    for (let tries = 0; ; tries++) {
      const { rows } = await client.query<{ ok: boolean }>('select pg_try_advisory_lock(hashtext($1)) as ok', [
        `singularity:${this.cfg.worldId}`,
      ])

      if (rows[0]!.ok) break
      if (tries % 15 === 0) console.log('Another server is running this world. Waiting for it to finish.')
      await new Promise((r) => setTimeout(r, 2000))
    }

    await client.query(TABLES)
  }

  private lost(e: Error) {
    if (this.closing) return
    console.error('Lost the database:', e.message)
    process.exit(1)
  }

  async load() {
    const { rows } = await this.db.query<{ state: World }>('select state from worlds where id = $1', [this.cfg.worldId])

    return rows[0]?.state ?? null
  }

  /** The state, the story and every payment are saved together or not at all. */
  async save(city: City) {
    const box = city.takeOutbox()
    const { events, ledger } = box
    const state = JSON.stringify(city.state)

    try {
      await this.db.query('begin')
      if (events.length)
        await this.db.query(
          "insert into events (world, id, at, body) select $1, (e->>'id')::bigint, (e->>'at')::float8, e from jsonb_array_elements($2::jsonb) e on conflict do nothing",
          [this.cfg.worldId, JSON.stringify(events)],
        )
      if (ledger.length)
        await this.db.query(
          'insert into ledger (world, id, at, from_account, to_account, amount, reason) select $1, r.id, r.at, r."from", r."to", r.amount, r.reason from jsonb_to_recordset($2::jsonb) as r(id bigint, at float8, "from" text, "to" text, amount bigint, reason text) on conflict do nothing',
          [this.cfg.worldId, JSON.stringify(ledger)],
        )
      await this.db.query(
        'insert into worlds (id, state) values ($1, $2) on conflict (id) do update set state = excluded.state, saved_at = now()',
        [this.cfg.worldId, state],
      )
      await this.db.query('commit')
    } catch (e) {
      await this.db.query('rollback').catch(() => {})
      city.returnOutbox(box)
      throw e
    }
  }

  async older(_city: City, before: number, { mine, readable }: Sight) {
    const { rows } = await this.db.query<{ body: StoryEvent }>(
      `select body from events where world = $1 and id < $2 and case body->>'private'
        when 'secret' then body->'who' ?| $3 when 'personality' then body->'who' ?| $4 else true end
      order by id desc limit $5`,
      [this.cfg.worldId, before, mine, readable, PAGE],
    )

    return rows.map((r) => r.body).reverse()
  }

  async about(_city: City, who: string[], before: number | null, { readable }: Sight) {
    const { rows } = await this.db.query<{ body: StoryEvent }>(
      `select body from events where world = $1 and body->'who' ?| $2 and ($3::bigint is null or id < $3)
      and body->>'kind' <> 'money' and (not body ? 'private' or (body->>'private' = 'personality' and body->'who' ?| $4))
      order by id desc limit $5`,
      [this.cfg.worldId, who, before, readable, PAGE],
    )

    return rows.map((r) => r.body).reverse()
  }

  async close() {
    this.closing = true
    await this.client?.end()
  }
}

export const openStore = (cfg: Config): Store => (cfg.databaseUrl ? new PostgresStore(cfg) : new FileStore(cfg))
