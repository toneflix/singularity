import { randomUUID } from 'node:crypto'
import type pg from 'pg'

export interface SavedProfile {
  handler: string
  bio: string
  picture: string | null
  /** The picture itself, in base64. */
  jpeg: string | null
}

export interface ProfileStore {
  get(handler: string): Promise<{ bio: string; picture: string | null }>
  /** The ids of these handlers' pictures, by handler. */
  picturesOf(handlers: string[]): Promise<Map<string, string>>
  /** Finds a picture by its own id. */
  picture(id: string): Promise<Buffer | null>
  setBio(handler: string, bio: string): Promise<void>
  /** Swaps or removes a picture. Every new one gets its own id. */
  setPicture(handler: string, jpeg: Buffer | null): Promise<void>
  clear(handler: string): Promise<void>
}

/** For trying the game on your own computer. */
export class FileProfiles implements ProfileStore {
  saved: SavedProfile[] = []
  private readonly save: () => Promise<void>

  constructor(save: () => Promise<void>) {
    this.save = save
  }

  async get(handler: string) {
    const { bio, picture } = this.of(handler)

    return { bio, picture }
  }

  async picturesOf(handlers: string[]) {
    const wanted = new Set(handlers)

    return new Map(this.saved.flatMap((p) => (p.picture && wanted.has(p.handler) ? [[p.handler, p.picture] as const] : [])))
  }

  async picture(id: string) {
    const jpeg = this.saved.find((p) => p.picture === id)?.jpeg

    return jpeg ? Buffer.from(jpeg, 'base64') : null
  }

  setBio(handler: string, bio: string) {
    return this.put({ ...this.of(handler), bio })
  }

  setPicture(handler: string, jpeg: Buffer | null) {
    return this.put({
      ...this.of(handler),
      picture: jpeg && randomUUID(),
      jpeg: jpeg && jpeg.toString('base64'),
    })
  }

  clear(handler: string) {
    this.saved = this.saved.filter((p) => p.handler !== handler)

    return this.save()
  }

  private of(handler: string): SavedProfile {
    return this.saved.find((p) => p.handler === handler) ?? { handler, bio: '', picture: null, jpeg: null }
  }

  private put(profile: SavedProfile) {
    this.saved = [...this.saved.filter((p) => p.handler !== profile.handler), profile]

    return this.save()
  }
}

export const PROFILE_TABLES = `
create table if not exists handler_profiles (handler text primary key references handlers (id) on delete cascade, bio text not null default '', picture uuid unique, jpeg bytea);`

/** Shares the accounts' connections. */
export class PostgresProfiles implements ProfileStore {
  private readonly pool: pg.Pool

  constructor(pool: pg.Pool) {
    this.pool = pool
  }

  async get(handler: string) {
    const { rows } = await this.pool.query<{ bio: string; picture: string | null }>(
      'select bio, picture from handler_profiles where handler = $1',
      [handler],
    )

    return rows[0] ?? { bio: '', picture: null }
  }

  async picturesOf(handlers: string[]) {
    const { rows } = await this.pool.query<{ handler: string; picture: string }>(
      'select handler, picture from handler_profiles where handler = any($1) and picture is not null',
      [handlers],
    )

    return new Map(rows.map((r) => [r.handler, r.picture]))
  }

  async picture(id: string) {
    const { rows } = await this.pool.query<{ jpeg: Buffer }>('select jpeg from handler_profiles where picture = $1', [id])

    return rows[0]?.jpeg ?? null
  }

  async setBio(handler: string, bio: string) {
    await this.pool.query(
      'insert into handler_profiles (handler, bio) values ($1, $2) on conflict (handler) do update set bio = $2',
      [handler, bio],
    )
  }

  async setPicture(handler: string, jpeg: Buffer | null) {
    await this.pool.query(
      'insert into handler_profiles (handler, picture, jpeg) values ($1, $2, $3) on conflict (handler) do update set picture = $2, jpeg = $3',
      [handler, jpeg && randomUUID(), jpeg],
    )
  }

  async clear(handler: string) {
    await this.pool.query('delete from handler_profiles where handler = $1', [handler])
  }
}
