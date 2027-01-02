import { HOUR, type PlaceId, dayOf, feelsLike, hourOf, isHot, isWet } from '@singularity/shared'

import type { Simulation } from '../game/sim.ts'

import { awake, bankOf, clamp, warm, type ActivityId, type City, type Person } from '../game/world.ts'

interface Tools {
  city: City
  simulation: Simulation
}

interface Ending {
  title: string
  text: string
  memory: string
  /** How anyone who was there with them remembers it. */
  shared: string
  lesson: string
}

/** Nobody gets in the sea when it feels colder than this, in °C. */
const TOO_COLD_TO_SWIM = 9

const IN_WATER: ActivityId[] = ['swim', 'surf']

/** Whether someone's in the sea, where the rain and their clothes don't matter. */
export const inWater = (p: Person) => p.doing.activity !== undefined && IN_WATER.includes(p.doing.activity)

/** Something to do at the beach. The numbers are for each hour spent doing it. */
abstract class Activity {
  abstract readonly id: ActivityId
  /** What someone is seen doing. */
  abstract readonly doing: string
  /** Follows "Go to the beach and", unless it isn't at the beach. */
  abstract readonly plan: string
  /** Follows "Ask Ada to come to the beach", or the trip if it's somewhere else. */
  abstract readonly asking: string
  readonly place: PlaceId = 'beach'
  /** Follows "Ask Ada to come". */
  readonly trip: string = 'to the beach'
  /** Whether anyone who's there doing the same can join in. */
  readonly joinable: boolean = true
  abstract readonly minutes: number
  abstract readonly calm: number
  abstract readonly company: number
  abstract readonly tiring: number
  /** How much it lifts someone's spirits. */
  abstract readonly lift: number
  /** How much closer it brings the people doing it together. */
  readonly bond: number = 2
  /** The earliest and latest hours to start. */
  readonly hours: readonly [number, number] = [8, 17]
  readonly ages: readonly [number, number] = [3, 200]
  /** Handsels to hire what you need from the hut. */
  readonly hire: number = 0
  readonly needsPartner: boolean = false
  /** Whether someone can hold an umbrella while they do it. */
  readonly handsFree: boolean = false
  protected readonly city: City
  protected readonly simulation: Simulation

  constructor(tools: Tools) {
    this.city = tools.city
    this.simulation = tools.simulation
  }

  /** How much this appeals to someone, from about 0 to 2. */
  abstract pull(p: Person): number

  abstract end(p: Person, others: Person[]): Ending

  /** Whether someone has what it takes to start this, and bring a friend. */
  ready(_: Person) {
    return true
  }

  /** Young children only do this with a grown-up on the beach. */
  private get inWater() {
    return IN_WATER.includes(this.id)
  }

  /** Whether someone could do this right now. */
  open(p: Person) {
    const hour = hourOf(this.city.state.time)
    const age = this.city.ageOf(p)
    const { now } = this.simulation.weather

    if (now.sky === 'storm' || (this.inWater && feelsLike(now) < TOO_COLD_TO_SWIM)) return false

    if (hour < this.hours[0] || hour > this.hours[1] || age < this.ages[0] || age > this.ages[1]) return false
    if (this.inWater && age < 13 && !this.grownUpWatching(p)) return false

    return !this.hire || this.city.moneyOf(this.simulation.payerFor(p)) >= this.hire * 5
  }

  private grownUpWatching(p: Person) {
    return this.city.living().some((o) => o !== p && o.place === 'beach' && awake(o) && this.city.isAdult(o))
  }

  protected names(people: Person[]) {
    return new Intl.ListFormat('en-GB').format(people.map((o) => o.name))
  }
}

class Waves extends Activity {
  readonly id = 'waves'
  readonly doing = 'Watching the waves roll in'
  readonly plan = 'sit and watch the waves'
  readonly asking = 'and watch the waves'
  readonly minutes = 70
  readonly calm = 7
  readonly company = 3
  readonly tiring = -4
  readonly lift = 2.5
  override readonly hours = [6, 21] as const
  override readonly handsFree = true

  pull(p: Person) {
    return 0.5 + (100 - p.needs.calm) / 80 + (1 - p.traits.social) * 0.5
  }

  end(p: Person, others: Person[]) {
    return others.length
      ? {
          title: `${this.names([p, ...others])} watch the waves`,
          text: 'Nobody said much, and nobody needed to.',
          memory: `I sat on the sand with ${this.names(others)} and watched the waves.`,
          shared: `I watched the waves with ${p.name}.`,
          lesson: 'Some people are easy to be quiet with.',
        }
      : {
          title: `${p.name} sits by the sea`,
          text: `Shoes off, feet in the sand. ${p.name} stayed longer than they meant to.`,
          memory: 'I sat on the beach and let the waves do the talking.',
          shared: '',
          lesson: 'The sea doesn’t fix anything, but it helps.',
        }
  }
}

class Swim extends Activity {
  readonly id = 'swim'
  readonly doing = 'Swimming in the sea'
  readonly plan = 'swim in the sea'
  readonly asking = 'for a swim'
  readonly minutes = 60
  readonly calm = 9
  readonly company = 6
  readonly tiring = 7
  readonly lift = 4

  pull(p: Person) {
    return (
      0.5 +
      p.traits.bold * 0.7 +
      (p.tribe === 'Tidekin' ? 0.3 : 0) +
      (isHot(this.simulation.weather.now) ? 0.6 : 0)
    )
  }

  end(p: Person, others: Person[]) {
    return {
      title: others.length ? `${this.names([p, ...others])} go swimming` : `${p.name} goes for a swim`,
      text: this.city.pick([
        'The first minute was awful. The rest was lovely.',
        'Out to the buoys and back, and only one argument with a jellyfish.',
        'Everyone on the sand heard the shriek when the cold hit.',
      ]),
      memory: others.length
        ? `I went swimming with ${this.names(others)}.`
        : 'I went for a swim. For a while I didn’t think about anything.',
      shared: `I went swimming with ${p.name}.`,
      lesson: 'Cold water clears my head like nothing else.',
    }
  }
}

class Surf extends Activity {
  readonly id = 'surf'
  readonly doing = 'Falling off a surfboard'
  readonly plan = 'hire a surfboard for 8 handsels'
  readonly asking = 'to try surfing'
  readonly minutes = 90
  readonly calm = 8
  readonly company = 6
  readonly tiring = 11
  readonly lift = 5
  override readonly ages = [12, 62] as const
  override readonly hire = 8

  pull(p: Person) {
    return p.traits.bold * 1.6 - 0.2 + (this.simulation.body(p).stamina - 50) / 100
  }

  end(p: Person, others: Person[]) {
    const stood = this.city.random() * 60 + this.simulation.body(p).stamina * 0.5 > 55

    return stood
      ? {
          title: `${p.name} catches a wave`,
          text: `${p.name} stood up and rode it all the way to the sand${others.length ? `, and ${this.names(others)} saw the whole thing` : ''}.`,
          memory: 'I caught a wave and rode it right to the sand.',
          shared: `I watched ${p.name} ride a wave right to the sand.`,
          lesson: 'I can do things I used to be scared of.',
        }
      : {
          title: `${p.name} falls off a surfboard`,
          text: `Eleven tries, eleven splashes. ${p.name} came out laughing.`,
          memory: 'I fell off a surfboard eleven times and laughed the whole time.',
          shared: `${p.name} and I fell off surfboards and laughed the whole time.`,
          lesson: 'I don’t have to be good at something to enjoy it.',
        }
  }
}

class Volleyball extends Activity {
  readonly id = 'volleyball'
  readonly doing = 'Playing volleyball on the sand'
  readonly plan = 'get a game of volleyball going'
  readonly asking = 'for a game of volleyball'
  readonly minutes = 60
  readonly calm = 7
  readonly company = 14
  readonly tiring = 9
  readonly lift = 5
  override readonly bond = 4
  override readonly ages = [9, 70] as const
  override readonly needsPartner = true

  pull(p: Person) {
    return p.traits.social * 1.3 + p.traits.bold * 0.3
  }

  end(p: Person, others: Person[]) {
    const rival = others[0]!
    const arm = (x: Person) => this.simulation.body(x).stamina + this.city.random() * 80
    const won = arm(p) > arm(rival)

    return {
      title: won ? `${p.name} beats ${rival.name} at volleyball` : `${rival.name} beats ${p.name} at volleyball`,
      text: this.city.pick([
        'The last point went on so long that people stopped to watch.',
        'There was a dispute about the line. There’s always a dispute about the line.',
        'Sand everywhere, and a rematch already promised.',
      ]),
      memory: won
        ? `I beat ${rival.name} at volleyball on the beach.`
        : `${rival.name} beat me at volleyball. I want a rematch.`,
      shared: won
        ? `${p.name} beat me at volleyball. I want a rematch.`
        : `I beat ${p.name} at volleyball on the beach.`,
      lesson: won ? 'I’m better company when I’m playing.' : 'Losing’s fine if the company’s good.',
    }
  }
}

class Sandcastle extends Activity {
  readonly id = 'sandcastle'
  readonly doing = 'Building a sandcastle'
  readonly plan = 'build a sandcastle'
  readonly asking = 'to build a sandcastle'
  readonly minutes = 80
  readonly calm = 7
  readonly company = 8
  readonly tiring = 1
  readonly lift = 3.5
  override readonly bond = 3

  pull(p: Person) {
    const age = this.city.ageOf(p)
    const parent = this.city.living().some((o) => o.guardian === p.id && this.city.ageOf(o) < 13)

    return age < 13 ? 2 : age < 18 ? 0.5 : p.traits.kind * 0.5 + (parent ? 0.7 : 0)
  }

  end(p: Person, others: Person[]) {
    return {
      title: `${others.length ? `${this.names([p, ...others])} build` : `${p.name} builds`} a sandcastle`,
      text: this.city.pick([
        'Four towers, a moat and a gull for a guard.',
        'It had a flag, a drawbridge and very strict rules about shoes.',
        'The tide took it in the end. They saluted it.',
      ]),
      memory: others.length
        ? `I built a sandcastle with ${this.names(others)}.`
        : 'I built a whole sandcastle, and nobody told me to hurry up.',
      shared: `I built a sandcastle with ${p.name}.`,
      lesson: 'Not everything has to last to be worth doing.',
    }
  }
}

class Bonfire extends Activity {
  readonly id = 'bonfire'
  readonly doing = 'Sitting round the bonfire'
  readonly plan = 'sit round the bonfire'
  readonly asking = 'and sit by the bonfire'
  readonly minutes = 100
  readonly calm = 7
  readonly company = 12
  readonly tiring = -1
  readonly lift = 4
  override readonly bond = 4
  override readonly hours = [18, 22] as const

  override open(p: Person) {
    if (isWet(this.simulation.weather.now)) return false

    return super.open(p) && (this.city.isAdult(p) || hourOf(this.city.state.time) < 20)
  }

  pull(p: Person) {
    return 0.7 + p.traits.social * 0.9 + (p.tribe === 'Lanternfolk' ? 0.3 : 0)
  }

  end(p: Person, others: Person[]) {
    return others.length
      ? {
          title: `${this.names([p, ...others])} sit round the bonfire`,
          text: this.city.pick([
            'Someone knew half a song, and that was enough.',
            'The stories got taller as the fire got lower.',
            'They stayed until it was only embers.',
          ]),
          memory: `I sat round the bonfire with ${this.names(others)} until it was embers.`,
          shared: `I sat round the bonfire with ${p.name} until it was embers.`,
          lesson: 'People say true things when they’re looking at a fire.',
        }
      : {
          title: `${p.name} lights the bonfire`,
          text: `${p.name} kept it going for whoever might turn up.`,
          memory: 'I sat by the bonfire on my own, and it wasn’t lonely.',
          shared: '',
          lesson: 'I’m better company for myself than I thought.',
        }
  }
}

const CATCH = { least: 12, most: 34 }

class Sail extends Activity {
  readonly id = 'sail'
  readonly doing = 'Out on the water'
  readonly plan = 'take the boat out'
  readonly asking = 'for an hour or two'
  override readonly place = 'sea'
  override readonly trip = 'out on the boat'
  override readonly joinable = false
  readonly minutes = 150
  readonly calm = 9
  readonly company = 8
  readonly tiring = 3
  readonly lift = 4.5
  override readonly bond = 4
  override readonly hours = [7, 18] as const

  override ready(p: Person) {
    return this.simulation.vehicles.ready(p, 'water') !== null
  }

  pull(p: Person) {
    return 0.6 + p.traits.bold * 0.6 + (1 - p.traits.social) * 0.3 + (p.tribe === 'Tidekin' ? 0.5 : 0)
  }

  /** Whoever's boat it is sells what they caught to the grocer. */
  private sellCatch(p: Person) {
    const worth = CATCH.least + Math.floor(this.city.random() * (CATCH.most - CATCH.least))

    return this.ready(p) && this.city.transfer('shop:grocer', bankOf(p.id), worth, 'fresh fish') ? worth : 0
  }

  end(p: Person, others: Person[]) {
    const host = [p, ...others].find((o) => this.ready(o))
    const name = (host && this.simulation.vehicles.ready(host, 'water')?.name) ?? 'the boat'
    const worth = this.sellCatch(p)
    const fish = worth ? ` The grocer paid ${worth} handsels for the catch.` : ''

    return {
      title: others.length ? `${this.names([p, ...others])} take ${name} out` : `${p.name} takes ${name} out`,
      text: `${this.city.pick([
        'Past the last buoy the city looks small enough to forgive.',
        'The engine cut out once. They don’t talk about how long for.',
        'A seal followed them most of the way home.',
      ])}${fish}`,
      memory: others.length
        ? `I was out on ${name} with ${this.names(others)}.`
        : `I took ${name} out on my own, and nobody could reach me.`,
      shared: `I was out on ${name} with ${p.name}.`,
      lesson: 'Everything’s quieter a mile out.',
    }
  }
}

/** A second go on the same day does less for someone. */
const AGAIN = 0.4

const MOST_TOGETHER = 4

/** How often an ordinary outing alone is worth a story. */
const ALONE_TOLD = 0.3

/** The beach: what there is to do there, who does it together, and what it does for them. */
export class Beach {
  private readonly city: City
  private readonly simulation: Simulation
  private readonly all: Record<ActivityId, Activity>

  constructor(tools: Tools) {
    this.city = tools.city
    this.simulation = tools.simulation
    this.all = {
      waves: new Waves(tools),
      swim: new Swim(tools),
      surf: new Surf(tools),
      volleyball: new Volleyball(tools),
      sandcastle: new Sandcastle(tools),
      bonfire: new Bonfire(tools),
      sail: new Sail(tools),
    }
  }

  plan = (id: ActivityId) => this.all[id].plan
  asking = (id: ActivityId) => this.all[id].asking
  trip = (id: ActivityId) => this.all[id].trip
  place = (id: ActivityId) => this.all[id].place

  /** How much someone likes an activity, from about 0 to 2. */
  taste = (p: Person, id: ActivityId) => this.all[id].pull(p)

  /** Whether someone could do this now, if they had what it takes. */
  mayGo = (p: Person, id: ActivityId) => this.fit(p) && this.all[id].open(p)

  private fit(p: Person) {
    return this.city.ageOf(p) >= 3 && p.health > 45 && p.needs.rest > 20 && p.needs.food > 20
  }

  /** People on the beach who'd join in with something. */
  private free(p: Person, a: Activity) {
    return this.city
      .living()
      .filter(
        (o) =>
          o !== p &&
          o.place === 'beach' &&
          ['play', 'idle'].includes(o.doing.what) &&
          o.doing.activity !== 'volleyball' &&
          this.fit(o) &&
          a.open(o),
      )
  }

  /** What someone could do there now, what they'd like best first. */
  ideas(p: Person, partner?: Person): { id: ActivityId; pull: number }[] {
    if (!this.fit(p) || (partner && !this.fit(partner))) return []

    return Object.values(this.all)
      .filter((a) => a.ready(p) && a.open(p) && (partner ? a.open(partner) : !a.needsPartner || this.free(p, a).length > 0))
      .map((a) => ({
        id: a.id,
        pull:
          (partner ? (a.pull(p) + a.pull(partner)) / 2 + (a.needsPartner ? 0.3 : 0) : a.pull(p)) -
          (p.played?.activity === a.id ? 0.5 : 0),
      }))
      .sort((a, b) => b.pull - a.pull)
  }

  private playedToday(p: Person) {
    return p.played !== undefined && dayOf(p.played.at) === dayOf(this.city.state.time)
  }

  /** How much the beach draws someone in an idle hour. */
  pull(p: Person) {
    const best = this.ideas(p)[0]

    if (!best) return 0

    return (
      (0.2 + Math.max(0, best.pull) * 0.6 + (this.simulation.spirits.isLow(p) ? 1 : 0)) *
      (this.playedToday(p) ? 0.3 : 1) *
      this.simulation.weather.appeal()
    )
  }

  /** Someone wanders down to the beach and does whatever appeals. */
  wander(p: Person) {
    const ideas = this.ideas(p).slice(0, 3)
    const weights = ideas.map((i) => Math.max(0.1, i.pull))
    let roll = this.city.random() * weights.reduce((a, b) => a + b, 0)
    const at = weights.findIndex((w) => (roll -= w) <= 0)

    return this.start(p, (ideas[at] ?? ideas[0])?.id)
  }

  /** Starts an activity, alone or together. Returns false if it can't happen any more. */
  start(p: Person, id: ActivityId | undefined, partner?: Person) {
    const a = id && this.all[id]

    if (!a || !this.fit(p) || !a.open(p) || !a.ready(p)) return false

    const friend = partner ?? (a.needsPartner ? this.keenest(p, this.free(p, a)) : undefined)

    if (a.needsPartner && !friend) return false
    if (friend && (!this.fit(friend) || !a.open(friend))) return false

    const people = friend ? [p, friend] : [p]

    if (a.hire && !this.payHire(people, a.hire)) return false

    const joining = this.city
      .living()
      .filter((o) => a.joinable && !people.includes(o) && o.place === a.place && o.doing.activity === a.id)
      .slice(0, MOST_TOGETHER - people.length)

    for (const o of people) {
      this.simulation.start(o, 'play', a.doing, a.place, a.minutes)
      if (!a.handsFree) this.simulation.wardrobe.foldUmbrella(o)
      o.doing.activity = a.id
      o.doing.fresh = !this.playedToday(o)
      o.doing.with = a.needsPartner ? [] : joining.map((x) => x.id)
      o.played = { activity: a.id, at: this.city.state.time }
    }

    if (friend) {
      p.doing.with!.push(friend.id)
      friend.doing.with!.push(p.id)
    }

    if (!a.needsPartner)
      for (const o of joining) o.doing.with = [...new Set([...(o.doing.with ?? []), ...people.map((x) => x.id)])]

    return true
  }

  private keenest(p: Person, people: Person[]) {
    return [...people].sort(
      (a, b) => (p.relationships[b.id]?.closeness ?? 0) - (p.relationships[a.id]?.closeness ?? 0),
    )[0]
  }

  /** Everyone pays for their own board, and nobody pays unless they all can. */
  private payHire(people: Person[], price: number) {
    const payers = people.map((o) => this.simulation.payerFor(o))

    if (payers.some((id) => this.city.moneyOf(id) < price * payers.filter((x) => x === id).length)) return false

    for (const id of payers) this.city.pay(id, 'city', price, 'surfboard hire')

    return true
  }

  /** How much calmer an hour of what they're doing makes someone. */
  calm(p: Person) {
    return p.doing.activity ? this.all[p.doing.activity].calm : 3
  }

  /** What part of an hour at the beach does for someone. */
  live(p: Person, hours: number) {
    const a = p.doing.activity && this.all[p.doing.activity]

    if (!a) return

    const together = (p.doing.with?.length ?? 0) > 0

    if (together) p.needs.company = clamp(p.needs.company + a.company * hours, 0, 100)

    p.needs.rest = clamp(p.needs.rest - a.tiring * hours, 0, 100)
    this.simulation.spirits.move(p, a.lift * (together ? 1.4 : 1) * (p.doing.fresh ? 1 : AGAIN) * hours)
  }

  /** What someone takes home with them: a memory, and people they're closer to. */
  finish(p: Person) {
    const a = p.doing.activity && this.all[p.doing.activity]

    if (!a) return

    const others = (p.doing.with ?? []).flatMap((id) => {
      const o = this.city.state.people[id]

      return o?.alive ? [o] : []
    })

    if (a.needsPartner && !others.length) return

    const low = this.simulation.spirits.isLow(p)
    const ending = a.end(p, others)

    for (const o of others) warm(p, o.id, a.bond)

    if (this.toldAlready(p)) return
    if (!others.length && !low && this.city.random() > ALONE_TOLD) return

    this.city.remember(
      p,
      ending.memory,
      low ? 6 : 4,
      others.map((o) => o.id),
      ending.lesson,
    )

    for (const o of others.filter((x) => !this.toldAlready(x))) this.city.remember(o, ending.shared, 4, [p.id])

    this.city.tell(
      'fun',
      [p.id, ...others.map((o) => o.id)],
      ending.title,
      low ? `${ending.text} ${p.name} needed that.` : ending.text,
      others.length || low ? 2 : 1,
    )
  }

  /** One outing makes one story, however many people were on it. */
  private toldAlready(p: Person) {
    const since = this.city.state.time - 3 * HOUR

    return this.city.state.events.some((e) => e.kind === 'fun' && e.at > since && e.who.includes(p.id))
  }
}
