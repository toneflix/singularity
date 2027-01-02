import { partsAt, type Embrace } from '@singularity/shared'
import type { Person } from '../models/game/world.ts'

/** How long someone may still be on their way after they've set off, and how long an embrace is told after it ends, in milliseconds. */
const ARRIVING = 62_000
const AFTER = 5_000

/** Puts couples who make out on the shared clock, so it looks the same on every screen. */
export class Couples {
  /** When everyone last made out, in game time. Null before anyone has looked. */
  private known: Map<string, number> | null = null
  private all: Embrace[] = []

  get embraces(): readonly Embrace[] {
    return this.all
  }

  /** `spotOf` tells where someone stands outdoors, and `left` when they last set off. */
  now(people: Person[], at: number, away: boolean, spotOf: (id: string) => number | null, left: (id: string) => number) {
    const first = !this.known
    const known = (this.known ??= new Map())

    this.all = this.all.filter((e) => partsAt(e) + AFTER > at)

    for (const p of people) {
      const last = p.embrace

      if (!last || p.id > last.with || known.get(p.id) === last.at) continue

      known.set(p.id, last.at)
      if (first || away) continue

      const who: Embrace['who'] = [p.id, last.with]
      const [a, b] = who.map(spotOf)

      if (!last.home && (a == null || b == null)) continue

      this.all.push({
        at: Math.max(at, ...who.map((id) => left(id) + ARRIVING), ...who.map((id) => this.busyUntil(id))),
        who,
        place: last.place,
        home: last.home,
        spots: last.home ? null : [a!, b!],
        further: last.further,
      })
    }
  }

  /** When someone's last embrace is over, or 0. */
  busyUntil(id: string) {
    return Math.max(0, ...this.all.filter((e) => e.who.includes(id)).map(partsAt))
  }

  /** Who someone's making out with at this moment, by id, or null. */
  partnerOf(id: string, at: number) {
    const embrace = this.all.find((e) => e.who.includes(id) && e.at <= at && partsAt(e) > at)

    return embrace?.who.find((o) => o !== id) ?? null
  }

  /** Whether someone ends up at a place behind a love bubble, instead of making their own way there. */
  cutsTo({ id, place, embrace }: Person, at: number) {
    return !!embrace?.further && place !== embrace.place && this.all.some((e) => e.further && e.who.includes(id) && e.place === embrace.place && partsAt(e) > at)
  }
}
