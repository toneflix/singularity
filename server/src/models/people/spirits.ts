import { SPIRITS, clockText, type SpiritsId } from '@singularity/shared'

import { clamp, hasMind, type City, type Person } from '../game/world.ts'

/** Hours it takes for someone's spirits to catch up with how their life is going. */
const PACE = 72

/** Feeling low hardly lifts by itself. Company and fun are what help. */
const LINGERS = 0.3

/** A new step only counts once someone is this far past the edge of it. */
const MARGIN = 4

const START = 60

const stepAt = (score: number) => [...SPIRITS].reverse().find((s) => score >= s.from) ?? SPIRITS[0]

/** How people have been feeling over several days, and what brings them down or lifts them. */
export class Spirits {
  private readonly city: City

  constructor(city: City) {
    this.city = city
  }

  private of(p: Person) {
    return (p.spirits ??= { score: START, id: 'steady' })
  }

  score(p: Person) {
    return p.spirits?.score ?? START
  }

  isLow(p: Person) {
    return this.city.ageOf(p) >= 3 && p.spirits?.id === 'low'
  }

  /** Spirits drift towards how calm and how cared for someone is. */
  live(p: Person, hours: number) {
    if (this.city.ageOf(p) < 3) return

    const heading = p.needs.calm * 0.7 + p.needs.company * 0.3

    const change = ((heading - this.of(p).score) * hours) / PACE

    this.move(p, change > 0 && this.isLow(p) ? change * LINGERS : change)
  }

  /** Lifts someone up, or knocks them down when `by` is negative. */
  move(p: Person, by: number) {
    const spirits = this.of(p)

    spirits.score = clamp(spirits.score + by, 0, 100)

    const up = stepAt(spirits.score - MARGIN)
    const down = stepAt(spirits.score + MARGIN)

    if (up.id !== down.id || up.id === spirits.id) return

    const before = spirits.id

    spirits.id = up.id
    this.notice(p, before, up.id)
  }

  private notice(p: Person, before: SpiritsId, now: SpiritsId) {
    if (!hasMind(p) || !p.alive) return

    if (now === 'low') {
      this.city.remember(p, 'Everything’s felt heavy for days.', 6, [], 'Some weeks you just have to get through.')
      this.city.confide(
        'feeling',
        'change',
        [p.id],
        `${p.name} is feeling low`,
        `${p.name} hasn’t been themselves for days. Company and a bit of fun would help.`,
        4,
      )
    } else if (before === 'low') {
      this.city.remember(p, 'I feel more like myself again.', 7, [], 'It does lift. It’s worth remembering that.')
      this.city.confide(
        'feeling',
        'change',
        [p.id],
        `${p.name} is feeling better`,
        `${p.name} caught themselves humming at ${clockText(this.city.state.time)}. It’s been a while.`,
        4,
      )
    }
  }

  /** What someone knows about how they've been. */
  ofYou(p: Person) {
    return this.isLow(p)
      ? 'You’ve been low for days. Not much feels worth doing, though being with people or doing something fun does help.'
      : p.spirits?.id === 'bright'
        ? 'You’ve been in good spirits lately.'
        : ''
  }

  /** What friends can see. */
  ofThem(p: Person, other: Person) {
    return this.isLow(other) && (p.relationships[other.id]?.closeness ?? 0) >= 20 ? 'hasn’t been themselves lately' : ''
  }

  view(p: Person): SpiritsId | null {
    return this.city.ageOf(p) < 3 ? null : this.of(p).id
  }
}
