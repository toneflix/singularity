import { LEADERS_PER_PAGE, STANDINGS, STANDING_AGE, type LeaderPage } from '@singularity/shared'
import type { Accounts } from '../accounts/accounts.ts'
import type { Game } from '../game/game.ts'
import type { ProfileStore } from './profilestore.ts'
import type { Person } from '../game/world.ts'

interface Tally {
  handler: string
  living: number
  /** How many of them the town has made up its mind about. */
  judged: number
  score: number
  steps: number
  best: Person | null
}

/** Ranks handlers by the average standing of their living characters, so having more of them is no advantage. */
export class Leaderboard {
  private readonly game: Game
  private readonly accounts: Accounts
  private readonly profiles: ProfileStore

  constructor(game: Game, accounts: Accounts, profiles: ProfileStore) {
    this.game = game
    this.accounts = accounts
    this.profiles = profiles
  }

  async page(me: string, asked: unknown): Promise<LeaderPage> {
    const ranked = this.ranked()
    const pages = Math.max(1, Math.ceil(ranked.length / LEADERS_PER_PAGE))
    const page = Math.min(pages - 1, Math.max(0, Math.trunc(Number(asked)) || 0))
    const start = page * LEADERS_PER_PAGE
    const shown = ranked.slice(start, start + LEADERS_PER_PAGE)
    const ids = shown.map((t) => t.handler)
    const [names, pictures] = await Promise.all([this.accounts.namesOf(ids), this.profiles.picturesOf(ids)])

    return {
      page,
      pages,
      handlers: ranked.length,
      leaders: shown.map((t, i) => ({
        place: start + i + 1,
        name: names.get(t.handler) ?? 'Someone',
        picture: pictures.get(t.handler) ?? null,
        yours: t.handler === me,
        standing: STANDINGS[Math.round(t.steps / t.judged)]!.id,
        best: t.best!.name,
        living: t.living,
      })),
      yours: this.placeIn(ranked, me),
    }
  }

  /** Counted from 1, or null for someone without a place. */
  placeOf(handler: string) {
    return this.placeIn(this.ranked(), handler)
  }

  private placeIn(ranked: Tally[], handler: string) {
    const at = ranked.findIndex((t) => t.handler === handler)

    return at < 0 ? null : at + 1
  }

  /** Every handler with a character old enough to be judged, best first. */
  private ranked() {
    return [...this.tallies().values()]
      .filter((t) => t.judged > 0)
      .sort((a, b) => b.score / b.judged - a.score / a.judged || (a.handler < b.handler ? -1 : 1))
  }

  private tallies() {
    const tallies = new Map<string, Tally>()

    for (const p of this.game.city.living()) {
      if (!p.handler) continue

      const tally = tallies.get(p.handler) ?? { handler: p.handler, living: 0, judged: 0, score: 0, steps: 0, best: null }

      tallies.set(p.handler, tally)
      tally.living++

      if (!p.standing || this.game.city.ageOf(p) < STANDING_AGE) continue

      const { id, score } = p.standing

      tally.judged++
      tally.score += score
      tally.steps += STANDINGS.findIndex((s) => s.id === id)
      if (!tally.best || score > tally.best.standing!.score) tally.best = p
    }

    return tallies
  }
}
