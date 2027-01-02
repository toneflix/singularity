import { STANDINGS, STANDING_AGE, standingAt, type StandingId, type StandingView } from '@singularity/shared'

import { JOBS } from './jobs.ts'

import { clamp, hasMind, type City, type Person } from '../game/world.ts'

import type { Homes } from '../property/homes.ts'

import type { Vehicles } from '../property/vehicles.ts'

import type { Wardrobe } from './wardrobe.ts'

/** How far someone's standing moves each day towards what their life deserves. */
const PACE = 0.2

/** A new step only counts once someone is this far past the edge of it. */
const MARGIN = 2

type Part = 'people' | 'work' | 'money' | 'rent' | 'home' | 'vehicle' | 'clothes'

const REASONS: Record<Part, [good: string, bad: string]> = {
  people: ['Well liked', 'Not well liked'],
  work: ['Steady work', 'Out of work'],
  money: ['Doing well for money', 'Short of money'],
  rent: ['', 'Behind on rent'],
  home: ['Owns their own home', 'Lives in a shared room'],
  vehicle: ['Turns up in style', ''],
  clothes: ['Dresses well', 'Scruffy lately'],
}

const NEWS: Record<Part, [good: string, bad: string]> = {
  people: ['It’s the way they treat people.', 'People remember how they’ve been treated.'],
  work: ['Good work gets noticed.', 'People have noticed they’re out of work.'],
  money: ['They’re doing well for themselves.', 'Everyone can see money’s tight.'],
  rent: ['They’ve caught up on the rent.', 'Word’s got round about the rent.'],
  home: ['They’ve got a place of their own.', 'Word’s got round that they live in a shared room.'],
  vehicle: ['Everyone’s seen what they turn up in.', 'They don’t turn up in style any more.'],
  clothes: ['They’ve been looking sharp lately.', 'They’ve looked a bit scruffy lately.'],
}

const OF_YOU: Record<StandingId, string> = {
  looked_down: 'People in town look down on you.',
  overlooked: 'People in town tend to overlook you.',
  ordinary: '',
  respected: 'People in town respect you.',
  looked_up: 'People in town look up to you.',
}

const OF_THEM: Record<StandingId, string> = {
  looked_down: 'looked down on in town',
  overlooked: 'easily overlooked in town',
  ordinary: '',
  respected: 'respected in town',
  looked_up: 'looked up to in town',
}

/** What the town makes of each person, and how much that matters to the people they meet. */
export class Standing {
  private readonly city: City
  private readonly wardrobe: Wardrobe
  private readonly homes: Homes
  private readonly vehicles: Vehicles

  constructor(city: City, wardrobe: Wardrobe, homes: Homes, vehicles: Vehicles) {
    this.city = city
    this.wardrobe = wardrobe
    this.homes = homes
    this.vehicles = vehicles
  }

  /** Children aren't judged, and everyone else starts in the middle. */
  score(p: Person) {
    return this.city.ageOf(p) < STANDING_AGE ? 50 : (p.standing?.score ?? 50)
  }

  /** What each part of someone's life adds to their standing or takes away. */
  private parts(p: Person): Record<Part, number> {
    const adult = this.city.isAdult(p)
    const job = p.job && JOBS[p.job]
    const views = this.city.living().flatMap((o) => o.relationships[p.id]?.closeness || [])
    const liked = views.reduce((a, b) => a + b, 0) / (views.length + 4)
    const smart = ((p.polish ?? 0.45) - 0.45) * 30
    const mayor = this.city.state.mayor === p.id ? 15 : 0

    return {
      people: clamp(liked * 0.5, -20, 20),
      work: mayor + (job ? clamp((job.wage - 75) / 5, 0, 7) : !adult ? 0 : this.city.ageOf(p) >= 65 ? 4 : -6),
      money: adult ? clamp((Math.log10(1 + this.city.moneyOf(p.id)) - 2.7) * 8, -6, 8) : 0,
      rent: p.overdueRent ? -8 : 0,
      home: adult ? this.homes.pride(p) : 0,
      vehicle: adult ? this.vehicles.pride(p) : 0,
      clothes: clamp(smart, -12, 12),
    }
  }

  private deserved(p: Person) {
    return clamp(
      Object.values(this.parts(p)).reduce((a, b) => a + b, 50),
      0,
      100,
    )
  }

  /** Gives someone the standing their life already deserves. */
  start(p: Person) {
    if (p.standing || this.city.ageOf(p) < STANDING_AGE) return

    p.polish ??= this.wardrobe.polish(p)

    const score = this.deserved(p)

    p.standing = { score, id: standingAt(score).id }
  }

  /** Once a day, the town sees what everyone has on and makes up its mind a little more. */
  daily() {
    for (const p of this.city.living()) {
      if (this.city.ageOf(p) < STANDING_AGE) continue

      this.start(p)
      p.polish! += (this.wardrobe.polish(p) - p.polish!) * PACE
      p.standing!.score += (this.deserved(p) - p.standing!.score) * PACE
      this.step(p, p.standing!)
    }
  }

  /** Moves someone up or down a step, and lets them and the handler know. */
  private step(p: Person, standing: NonNullable<Person['standing']>) {
    const up = standingAt(standing.score - MARGIN)
    const down = standingAt(standing.score + MARGIN)

    if (up.id !== down.id || up.id === standing.id) return

    const better = up.from > STANDINGS.find((s) => s.id === standing.id)!.from

    standing.id = up.id

    if (!hasMind(p)) return

    const [part] = this.ranked(p, better)[0] ?? ['people' as const]
    const why = NEWS[part][better ? 0 : 1]

    this.city.tell(
      'change',
      [p.id],
      {
        looked_down: `People look down on ${p.name}`,
        overlooked: better ? `${p.name} isn’t looked down on any more` : `People overlook ${p.name}`,
        ordinary: better ? `People have time for ${p.name} again` : `${p.name} loses some respect`,
        respected: better ? `People respect ${p.name} now` : `${p.name} loses a little shine`,
        looked_up: `People look up to ${p.name}`,
      }[standing.id],
      why,
      3,
    )
    this.city.remember(
      p,
      better
        ? 'People in town treat me with more respect lately.'
        : 'People in town don’t look at me the way they did.',
      5,
      [],
      better
        ? 'How I carry myself counts.'
        : p.traits.ambition > 0.6
          ? 'I’ll show them.'
          : 'People can think what they like.',
    )
  }

  /** The parts that help or hurt, strongest first. */
  private ranked(p: Person, good: boolean) {
    return (Object.entries(this.parts(p)) as [Part, number][])
      .filter(([, v]) => (good ? v >= 3 : v <= -3))
      .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
  }

  /** Who treats people differently because of their standing. */
  cares = (p: Person) => this.city.ageOf(p) >= STANDING_AGE && p.traits.ambition >= 0.6 && p.traits.kind < 0.75

  /** How far standing alone moves someone who cares about it when they meet, from -2 to 2. */
  impression(p: Person, other: Person) {
    if (!this.cares(p) || Math.abs(p.relationships[other.id]?.closeness ?? 0) > 25) return 0

    return Math.round(clamp((this.score(other) - 50) / 10, -2, 2))
  }

  ofYou(p: Person) {
    return p.standing && this.city.ageOf(p) >= STANDING_AGE ? OF_YOU[p.standing.id] : ''
  }

  /** What someone who cares about standing knows of another person's. */
  ofThem(p: Person, other: Person) {
    return this.cares(p) && other.standing && this.city.ageOf(other) >= STANDING_AGE ? OF_THEM[other.standing.id] : ''
  }

  view(p: Person): StandingView | null {
    if (!p.standing || this.city.ageOf(p) < STANDING_AGE) return null

    const reasons = [true, false].flatMap((good) =>
      this.ranked(p, good).map(([part, v]) => ({ text: REASONS[part][good ? 0 : 1], good, size: Math.abs(v) })),
    )

    return {
      id: p.standing.id,
      reasons: reasons
        .sort((a, b) => b.size - a.size)
        .slice(0, 3)
        .map(({ text, good }) => ({ text, good })),
    }
  }
}
