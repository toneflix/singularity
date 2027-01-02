import { HOUR, PLACES, hourOf, isOutdoors, type Home } from '@singularity/shared'
import { inWater } from '../city/beach.ts'
import type { Act } from '../story/moments.ts'
import type { Simulation } from '../game/sim.ts'
import { awake, clamp, warm, type City, type Person, type Trigger } from '../game/world.ts'

interface Tools {
  city: City
  simulation: Simulation
}

type Add = (act: Act, label: string, pull: number) => void

/** How long a couple waits before making out again, in game minutes. */
const AGAIN = 10 * HOUR

/** How close two people have to feel, and how long they stay put for it and curl up after it, in game minutes. */
const FOND = 45
const STAY = 15
const CURLED_UP = 90

const LINES = {
  kiss: ['Come here.', 'I’ve wanted to do that all day.', 'Stop talking a second.', 'You’ve got something on your lip. Me, in a minute.'],
  kiss_back: ['About time.', 'Do that again.', 'Took you long enough.', 'Mm. Hello to you too.'],
  pull_away: ['Not now, love.', 'Later. I’m not in the mood.', 'Hold that thought.'],
}

/** Couples making out, and where it goes from there. */
export class Romance {
  private readonly city: City
  private readonly simulation: Simulation

  constructor({ city, simulation }: Tools) {
    this.city = city
    this.simulation = simulation
  }

  /** Kissing whoever they're with, if that's their partner. */
  options(p: Person, add: Add) {
    const other = this.city.living().find((o) => this.isCouple(p, o) && this.mayKiss(p, o))

    if (!other || other.waiting.some((t) => t.type === 'kissed')) return

    const pull = this.fondness(p, other) / 40 + (100 - p.needs.company) / 100 - 0.6
    const late = hourOf(this.city.state.time) >= 19 ? 0.5 : 0

    add({ do: 'kiss', to: other.id, further: false }, `Kiss ${other.name}`, pull)
    if (this.hostFor(p, other))
      add(
        { do: 'kiss', to: other.id, further: true },
        this.homeOf(p, other) ? `Kiss ${other.name} and see where it goes` : `Kiss ${other.name} and ask them home with you`,
        pull - 0.8 + late,
      )
  }

  /** What someone can do when their partner kisses them. */
  answers(p: Person, { by, further }: Extract<Trigger, { type: 'kissed' }>, add: Add) {
    const other = this.city.state.people[by]

    if (!other || !this.mayKiss(p, other)) return add({ do: 'carry_on' }, 'Carry on with what you’re doing', 1)

    const pull = this.fondness(p, other) / 30

    add({ do: 'kiss_back', to: by, further: false }, `Kiss ${other.name} back`, pull)
    if (further && this.hostFor(p, other))
      add(
        { do: 'kiss_back', to: by, further: true },
        this.homeOf(p, other) ? `Kiss ${other.name} back and see where it goes` : `Kiss ${other.name} back and go home together`,
        pull,
      )
    add({ do: 'pull_away', to: by }, `Tell ${other.name} not now`, 0.8 + (p.needs.rest < 25 || p.needs.calm < 20 ? 1.2 : 0))
  }

  lines = (act: keyof typeof LINES) => LINES[act]

  kiss(p: Person, other: Person, further: boolean, text: string) {
    if (!this.mayKiss(p, other)) return false

    this.simulation.give(other, { type: 'kissed', by: p.id, further, text })

    return true
  }

  kissBack(p: Person, other: Person, further: boolean, words: string) {
    if (!this.mayKiss(p, other)) return false

    const { time } = this.city.state
    const { place } = p
    const home = this.homeOf(p, other)
    const host = further ? this.hostFor(p, other) : null

    for (const [a, b] of this.both(p, other)) {
      a.embrace = { with: b.id, at: time, place, home: home?.id ?? null, further: !!host }
      a.doing.until = Math.max(a.doing.until, time + STAY)
      a.needs.company = clamp(a.needs.company + 20, 0, 100)
      a.needs.calm = clamp(a.needs.calm + 12, 0, 100)
      this.simulation.spirits.move(a, 4)
      warm(a, b.id, host ? 4 : 2)
      this.city.remember(a, this.memory(b, home, host), host ? 5 : 4, [b.id])
    }

    if (host) for (const [a, b] of this.both(p, other)) this.curlUp(a, b, host)
    this.tell(p, other, { home, host, words })

    return true
  }

  pullAway(p: Person, other: Person) {
    this.city.remember(other, `I kissed ${p.name}, and they said not now.`, 3, [p.id])

    return true
  }

  private both = (p: Person, other: Person): [Person, Person][] => [
    [p, other],
    [other, p],
  ]

  private fondness = (p: Person, other: Person) => p.relationships[other.id]?.closeness ?? 0

  private isCouple = (a: Person, b: Person) =>
    a.relationships[b.id]?.label === 'partner' && b.relationships[a.id]?.label === 'partner'

  /** Whether a couple could make out right now: both adults, free, fond of each other, and in the same spot. */
  private mayKiss(a: Person, b: Person) {
    const { time } = this.city.state
    const isReady = (p: Person, other: Person) =>
      p.alive &&
      this.city.isAdult(p) &&
      awake(p) &&
      !['work', 'heal'].includes(p.doing.what) &&
      !inWater(p) &&
      this.fondness(p, other) >= FOND &&
      (!p.embrace || time - p.embrace.at >= AGAIN)

    if (!this.isCouple(a, b) || a.place !== b.place || !isReady(a, b) || !isReady(b, a)) return false

    return !!this.homeOf(a, b) || (isOutdoors(a.place) && a.place !== 'sea')
  }

  /** The home they're both in, if they are. */
  private homeOf(a: Person, b: Person): Home | null {
    const { homes } = this.simulation

    return homes.all().find((h) => homes.isIn(a, h) && homes.isIn(b, h)) ?? null
  }

  /** Where they could be alone together: where they are, or a home one of them lives in, with no children there. */
  private hostFor(a: Person, b: Person): Home | null {
    const { homes } = this.simulation
    const here = this.homeOf(a, b)
    const choices = here ? [here] : [homes.of(a), homes.of(b)]

    return choices.find((h) => h && homes.inside(h).every((o) => this.city.isAdult(o))) ?? null
  }

  private curlUp(p: Person, other: Person, host: Home) {
    this.simulation.start(p, 'rest', `Curled up with ${other.name}`, host.place, CURLED_UP)
    p.doing.with = [other.id]
    if (p.address !== host.id) p.doing.host = host.id
  }

  private memory(other: Person, home: Home | null, host: Home | null) {
    if (!host) return home ? `${other.name} and I kissed at home.` : `${other.name} and I kissed in front of everyone.`

    return home ? `${other.name} and I had the place to ourselves.` : `${other.name} and I went home together.`
  }

  /** What happens at home is only for the handlers of the two of them. */
  private tell(p: Person, other: Person, { home, host, words }: { home: Home | null; host: Home | null; words: string }) {
    const who = [p.id, other.id]
    const both = `${other.name} and ${p.name}`
    const quote = words ? `“${words}”` : ''

    if (home)
      this.city.confide(
        'secret',
        'love',
        who,
        host ? `${both} have the place to themselves` : `${both} kiss at home`,
        host ? 'Nobody’s answering the door.' : quote || 'The washing-up can wait.',
        3,
      )
    else
      this.city.tell(
        'love',
        who,
        host ? `${both} go home together` : `${both} kiss at ${PLACES[p.embrace!.place].name}`,
        quote || 'Somebody whistled. They didn’t stop.',
        3,
      )
  }
}
