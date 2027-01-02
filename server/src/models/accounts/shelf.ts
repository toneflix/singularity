import { newToken } from './passwords.ts'

const MOST = 10_000

/** Keeps things for a short while, each behind a ticket nobody can guess. */
export class Shelf<T> {
  private readonly kept = new Map<string, { thing: T; until: number }>()
  private readonly lasts: number

  constructor(lasts: number) {
    this.lasts = lasts
  }

  put(thing: T, now = Date.now()): string {
    const ticket = newToken()

    for (const [key, { until }] of this.kept) {
      if (until > now && this.kept.size < MOST) break
      this.kept.delete(key)
    }

    this.kept.set(ticket, { thing, until: now + this.lasts })

    return ticket
  }

  look(ticket: unknown, now = Date.now()): T | null {
    const found = typeof ticket === 'string' ? this.kept.get(ticket) : undefined

    return found && found.until > now ? found.thing : null
  }

  take(ticket: unknown, now = Date.now()): T | null {
    const thing = this.look(ticket, now)

    if (typeof ticket === 'string') this.kept.delete(ticket)

    return thing
  }
}
