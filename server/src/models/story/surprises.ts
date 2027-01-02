import { DAY, HOUR, dayOf, hourOf, isWet } from '@singularity/shared'
import { spark, type Decisions } from './moments.ts'
import type { Simulation } from '../game/sim.ts'
import { awake, bankOf, cashOf, clamp, hasMind, savingsOf, warm, type City, type JobId, type Person } from '../game/world.ts'

interface Tools {
  city: City
  simulation: Simulation
  decisions: Decisions
}

/** Something nobody planned. Returns false when the city isn't in the right state for it. */
abstract class Surprise {
  abstract readonly name: string
  /** How likely this is next to the others. */
  readonly weight: number = 1
  protected readonly city: City
  protected readonly simulation: Simulation
  protected readonly decisions: Decisions

  constructor(tools: Tools) {
    this.city = tools.city
    this.simulation = tools.simulation
    this.decisions = tools.decisions
  }

  abstract happen(): boolean

  protected shuffle(list: Person[]) {
    return list
      .map((p) => [this.city.random(), p] as const)
      .sort((a, b) => a[0] - b[0])
      .map(([, p]) => p)
  }

  /** Everyone old enough to have a part in it. */
  protected people() {
    return this.city.living().filter((p) => this.city.ageOf(p) >= 3)
  }

  protected awake() {
    return this.shuffle(this.people().filter(awake))
  }

  protected closeness(p: Person, o: Person) {
    return p.relationships[o.id]?.closeness ?? 0
  }
}

const WATERFRONT: string[] = ['docks', 'pier', 'beach', 'sea']

class Storm extends Surprise {
  readonly name = 'storm'

  happen() {
    const people = this.awake()
    const victim = people.find((p) => this.city.isAdult(p) && WATERFRONT.includes(p.place) && p.health > 60)

    if (!victim) return false

    const near = people.filter((p) => p !== victim)
    const witness =
      near.find((p) => p.place === victim.place) ?? near.find((p) => [...WATERFRONT, 'bar'].includes(p.place))

    if (!witness) return false

    this.simulation.weather.brew(4 * HOUR)
    for (const p of people) p.needs.calm = clamp(p.needs.calm - 10, 0, 100)

    this.city.tell(
      'news',
      [victim.id],
      'A storm hits the harbour',
      `The lights go out along the front. ${victim.name} is still out there.`,
      4,
    )
    this.simulation.give(witness, { type: 'dilemma', name: 'rescue', by: victim.id })

    return true
  }
}

class LostPurse extends Surprise {
  readonly name = 'purse'
  override readonly weight = 1.4

  happen() {
    const people = this.awake()
    const loser = people.find((p) => this.city.isAdult(p) && this.city.moneyOf(p.id) > 220)
    const finder = people.find((p) => p !== loser && hasMind(p))

    if (!loser || !finder) return false

    const amount = 50 + Math.floor(this.city.random() * 9) * 10

    if (!this.city.pay(loser.id, cashOf(finder.id), amount, 'a lost purse')) return false
    this.city.remember(loser, `I lost my purse, with ${amount} in it.`, 6)
    this.simulation.give(finder, { type: 'dilemma', name: 'purse', by: loser.id, amount })

    return true
  }
}

class StallFire extends Surprise {
  readonly name = 'fire'

  happen() {
    const trades: JobId[] = ['baker', 'grocer', 'barkeep']
    const owner = this.shuffle(this.city.living()).find((p) => p.job && trades.includes(p.job))

    if (!owner) return false

    const cost = Math.min(160, this.city.balance(savingsOf(owner.id)))
    const more = Math.min(160 - cost, Math.max(0, this.city.balance(bankOf(owner.id)) - 60))

    if (cost) this.city.transfer(savingsOf(owner.id), 'city', cost, 'repairs after the fire')
    if (more) this.city.transfer(bankOf(owner.id), 'city', more, 'repairs after the fire')
    owner.needs.calm = clamp(owner.needs.calm - 40, 0, 100)
    this.city.remember(
      owner,
      `There was a fire. I lost ${cost + more} handsels’ worth in one night.`,
      9,
      [],
      'You can do everything right and still smell smoke.',
    )
    this.city.tell(
      'news',
      [owner.id],
      `Fire at ${owner.name}’s ${owner.job === 'barkeep' ? 'bar' : 'stall'}`,
      `Nobody’s hurt, but it’ll cost ${cost + more} handsels to put right.`,
      5,
    )

    const neighbours = this.city
      .living()
      .filter((p) => p !== owner && hasMind(p) && this.city.isAdult(p))
      .sort((a, b) => this.closeness(owner, b) - this.closeness(owner, a))
      .slice(0, 3)

    for (const p of neighbours) this.simulation.give(p, { type: 'dilemma', name: 'chip_in', by: owner.id, amount: 40 })

    return true
  }
}

class NewForeman extends Surprise {
  readonly name = 'foreman'
  override readonly weight = 0.8

  happen() {
    const boss = this.city.living().find((p) => p.job === 'foreman')
    const crew = this.city
      .living()
      .filter((p) => p.job === 'docker' && hasMind(p))
      .sort((a, b) => b.traits.ambition - a.traits.ambition)

    if (!boss || hasMind(boss) || !crew.length || dayOf(this.city.state.time) < 6) return false
    this.simulation.give(crew[0]!, {
      type: 'dilemma',
      name: 'offer',
      by: boss.id,
      ...(crew[1] ? { third: crew[1].id } : {}),
    })
    this.city.tell(
      'work',
      [boss.id],
      `${boss.name} is stepping down`,
      `${boss.name}’s back has had enough. The docks need a new foreman.`,
      4,
    )

    return true
  }
}

class WrongPerson extends Surprise {
  readonly name = 'accused'

  happen() {
    const people = this.awake()
    const owner = this.city.living().find((p) => p.job === 'grocer' || p.job === 'barkeep')
    const blamed = people
      .filter((p) => p !== owner && hasMind(p) && this.city.isAdult(p))
      .sort((a, b) => a.traits.honest - b.traits.honest)
      .slice(0, 5)

    const by = blamed.length ? this.city.pick(blamed) : undefined
    const witness =
      by &&
      people
        .filter((p) => p !== owner && p !== by && hasMind(p))
        .sort((a, b) => Math.abs(this.closeness(b, by)) - Math.abs(this.closeness(a, by)))[0]

    if (!owner || !by || !witness) return false
    this.city.tell(
      'trouble',
      [owner.id, by.id],
      `${owner.name} calls ${by.name} a thief`,
      `The takings are short, and ${by.name} was the last one in.`,
      4,
    )
    this.simulation.give(witness, { type: 'dilemma', name: 'accused', by: by.id, third: owner.id })

    return true
  }
}

class Fever extends Surprise {
  readonly name = 'fever'

  happen() {
    const sick = this.shuffle(this.people().filter((p) => p.health > 70)).slice(0, 3)

    if (sick.length < 3) return false

    for (const p of sick) {
      p.health = clamp(p.health - 25, 45, 100)
      p.needs.rest = clamp(p.needs.rest - 20, 0, 100)
      this.city.remember(p, 'I caught the fever that’s going round.', 5)
    }

    this.city.tell(
      'news',
      sick.map((p) => p.id),
      'There’s a fever going round',
      `${sick
        .map((p) => p.name)
        .join(', ')
        .replace(/, ([^,]*)$/, ' and $1')} have gone home shivering.`,
      4,
    )

    const patient = sick.find(hasMind) ?? sick[0]!
    const visitor = this.city
      .living()
      .filter((p) => !sick.includes(p) && hasMind(p) && this.city.isAdult(p))
      .sort((a, b) => this.closeness(b, patient) - this.closeness(a, patient))
      .slice(0, 3)

    if (visitor.length)
      this.simulation.give(this.city.pick(visitor), { type: 'dilemma', name: 'sickbed', by: patient.id })

    return true
  }
}

class LanternNight extends Surprise {
  readonly name = 'lanterns'
  override readonly weight = 0.7

  happen() {
    if (hourOf(this.city.state.time) < 17 || isWet(this.simulation.weather.now)) return false

    const crowd = this.awake().filter((p) => p.doing.what !== 'work' && p.health > 45)

    if (crowd.length < 5) return false

    for (const p of crowd) {
      this.simulation.start(p, 'idle', 'Out in the square for Lantern Night', 'square', 150)
      p.needs.calm = clamp(p.needs.calm + 25, 0, 100)
      p.needs.company = clamp(p.needs.company + 30, 0, 100)
      p.nextMoment = Math.min(p.nextMoment, this.city.state.time + 20 + Math.floor(this.city.random() * 90))
      for (const o of crowd) if (o !== p && Math.abs(this.closeness(p, o)) > 5) warm(p, o.id, 3)
    }

    this.city.tell(
      'news',
      [],
      'Lantern Night',
      `${crowd.length} people in the square, lights on every string, and nobody in a hurry. Things get said on nights like this.`,
      4,
    )

    return true
  }
}

class Overheard extends Surprise {
  readonly name = 'overheard'
  override readonly weight = 2.6

  happen() {
    const { secrets } = this.decisions
    const found = this.shuffle(this.awake().filter(hasMind))

    for (const p of found) {
      const options = secrets.live().filter((s) => s.owner !== p.id && !s.knownBy.includes(p.id))

      if (!options.length) continue

      const near = options.filter((s) => s.hurts.includes(p.id) || p.relationships[s.owner])
      const s = this.city.pick(near.length ? near : options)

      this.city.tell('trouble', [p.id, s.owner], `${p.name} ${s.clue}`, s.theirs, 4)
      secrets.learn(p, s)

      return true
    }

    return false
  }
}

/** Someone does something they'd rather nobody knew. */
class NewSecret extends Surprise {
  readonly name = 'secret'
  override readonly weight = 1.8

  happen() {
    const { secrets } = this.decisions

    if (secrets.live().length >= ENOUGH_SECRETS) return false

    for (const p of this.awake().filter((x) => hasMind(x) && !secrets.ownedBy(x).length)) {
      const friends = Object.values(p.relationships)
        .filter((r) => r.closeness > 25 && this.city.state.people[r.id]?.alive)
        .map((r) => this.city.state.people[r.id]!)

      if (!friends.length) continue

      const s = secrets.add({ owner: p.id, ...this.invent(p, this.city.pick(friends), friends) })

      this.city.remember(p, s.mine, 7, s.hurts.slice(0, 1))
      this.city.tell('trouble', [p.id], `${p.name} is hiding something`, `“${s.mine}”`, 3)

      return true
    }

    return false
  }

  private invent(p: Person, o: Person, friends: Person[]) {
    const crush = friends.find((f) => spark(p, f) && this.decisions.mayDate(p, f))

    if (crush && this.city.random() < 0.5)
      return {
        mine: `I think about ${crush.name} all the time, and I’ve told nobody.`,
        theirs: `${p.name} is head over heels for ${crush.name} and too scared to say so.`,
        clue: `finds a letter to ${crush.name} that was never sent`,
        sort: 'worry' as const,
        hurts: [crush.id],
      }

    return this.city.pick([
      {
        mine: `I told ${o.name} I was busy all week. I just couldn’t face anyone.`,
        theirs: `${p.name} has been making excuses not to see ${o.name}.`,
        clue: 'catches an excuse that doesn’t add up',
        sort: 'lie' as const,
        hurts: [o.id],
      },
      {
        mine: `I broke something ${o.name} loved, and I let the gulls take the blame.`,
        theirs: `${p.name} broke something ${o.name} loved and blamed it on the gulls.`,
        clue: 'finds broken pieces wrapped in newspaper',
        sort: 'lie' as const,
        hurts: [o.id],
      },
      {
        mine: `I told someone ${o.name}’s private business, and now it’s going round.`,
        theirs: `${p.name} is the one who’s been talking about ${o.name}’s private business.`,
        clue: 'traces a rumour back to where it started',
        sort: 'lie' as const,
        hurts: [o.id],
      },
      {
        mine: `I keep having dizzy spells. If I tell ${o.name}, it’s real.`,
        theirs: `${p.name} keeps having dizzy spells and hasn’t told ${o.name}.`,
        clue: 'sees someone holding on to a wall, waiting for it to pass',
        sort: 'worry' as const,
        hurts: [o.id],
      },
      {
        mine: `I leave bread on ${o.name}’s step on bad weeks. I’d die if anyone knew it was me.`,
        theirs: `${p.name} is the one who leaves bread on ${o.name}’s step on bad weeks.`,
        clue: 'sees someone hurry away from a doorstep at dawn',
        sort: 'worry' as const,
        hurts: [o.id],
      },
    ])
  }
}

/** What a repair costs, as a share of a new one. */
const REPAIRS = { least: 0.06, most: 0.14 }

/** How often the least reliable vehicles break down, where 1 is ordinary. */
const MOST_TROUBLE = 1.6

class Breakdown extends Surprise {
  readonly name = 'breakdown'
  override readonly weight = 1.9

  happen() {
    const { vehicles } = this.simulation
    const owner = this.awake().find((p) => vehicles.usedBy(p).some((v) => v.owner === p.id && !v.repair))
    const v = owner && this.city.pick(vehicles.usedBy(owner).filter((x) => x.owner === owner.id && !x.repair))

    if (!owner || !v) return false

    if (this.city.random() * MOST_TROUBLE > vehicles.make(v).trouble) return false

    const { on } = vehicles.model(v)
    const { price } = vehicles.make(v)
    const share = REPAIRS.least + this.city.random() * (REPAIRS.most - REPAIRS.least)
    const crashed = this.city.random() < owner.traits.bold * 0.6
    const wheels = on === 'land'

    v.repair = Math.max(8, Math.round(price * share))
    owner.needs.calm = clamp(owner.needs.calm - (crashed ? 30 : 15), 0, 100)
    if (crashed) owner.health = clamp(owner.health - 12, Math.min(owner.health, 25), 100)

    this.city.remember(
      owner,
      crashed
        ? `I crashed ${v.name}. It’ll be ${v.repair} to put right.`
        : `${v.name[0]!.toUpperCase()}${v.name.slice(1)} gave up on me. It’ll be ${v.repair} to put right.`,
      crashed ? 7 : 5,
      [],
      crashed ? 'I was going too fast, and not only on the road.' : 'The more you own, the more there is to break.',
    )
    this.city.tell(
      'trouble',
      [owner.id],
      crashed ? `${owner.name} crashes ${v.name}` : `${owner.name}’s ${vehicles.model(v).name} breaks down`,
      crashed
        ? `${wheels ? 'A lamp post came off worst' : 'The pier didn’t move, and the boat did'}. ${owner.name} is bruised, and owes ${v.repair} handsels for repairs.`
        : `There was a bang, then a lot of nothing. It’ll cost ${v.repair} handsels to fix.`,
      crashed ? 4 : 3,
    )

    return true
  }
}

const ENOUGH_SECRETS = 7
const REMEMBERED = 3

/** Keeps the city from ever being too quiet. */
export class Surprises {
  private readonly city: City
  private readonly all: Surprise[]

  constructor(tools: Tools) {
    this.city = tools.city
    this.all = [Storm, LostPurse, StallFire, NewForeman, WrongPerson, Fever, LanternNight, Overheard, NewSecret, Breakdown].map((S) => new S(tools))
  }

  /** Called every hour. Something happens about every day and a half, in daylight or early evening. */
  hourly() {
    const w = this.city.state
    const hour = hourOf(w.time)

    w.nextSurprise ??= w.time + 5 * HOUR
    if (w.time < w.nextSurprise) return

    if (hour < 8 || hour > 21) {
      w.nextSurprise = w.time + (((32 - hour) % 24) + Math.floor(this.city.random() * 13)) * HOUR

      return
    }

    const past = (w.surprises ??= [])
    let left = this.all.filter((s) => !past.includes(s.name) || s.name === 'overheard' || s.name === 'secret')

    while (left.length) {
      let roll = this.city.random() * left.reduce((a, s) => a + s.weight, 0)
      const next = left.find((s) => (roll -= s.weight) <= 0) ?? left[0]!

      if (next.happen()) {
        past.push(next.name)
        past.splice(0, past.length - REMEMBERED)
        w.nextSurprise = w.time + DAY + Math.floor(this.city.random() * DAY)

        return
      }

      left = left.filter((s) => s !== next)
    }
  }
}
