import { BABY_DAYS, DAY, YEAR, hourOf } from '@singularity/shared'

import type { Simulation } from '../game/sim.ts'

import { awake, bankOf, clamp, trustOf, type City, type Person } from '../game/world.ts'

/** The chance, every ten minutes, that someone nearby notices a child with nobody. */
const NOTICE = { baby: 0.014, child: 0.01 }

/** Points of health an hour that sleeping rough costs. */
const COLD = { child: 0.45, teen: 0.1 }

const ALLOWANCE = 40
const FIND_TRUST = 0.04

export const CLUE_TEXT = {
  locket: 'The locket has a name inside, and the bank knows it.',
  letter: 'The letter was from a lawyer, and it had been waiting to be opened.',
  birthmark: 'An old clerk at the bank saw the birthmark and went very quiet.',
} as const

/** What happens to anyone under 18 who has nobody, and to the money hidden for them. */
export class Fending {
  private readonly city: City
  private readonly simulation: Simulation

  constructor(city: City, simulation: Simulation) {
    this.city = city
    this.simulation = simulation
  }

  private get w() {
    return this.city.state
  }

  /** Ten minutes with nobody. */
  live(p: Person) {
    const age = this.city.ageOf(p)
    const { alone } = p

    if (!alone) return

    if (age < 3) {
      const left = 1 - (this.w.time - alone.since) / (BABY_DAYS * DAY)

      p.needs.food = Math.max(p.needs.food, 5)
      p.health = Math.min(p.health, clamp(left * 100, 0, 100))
      if (p.health <= 0) return this.lost(p)
    } else {
      p.health = clamp(p.health - ((age < 13 ? COLD.child : COLD.teen) * this.simulation.weather.harshness()) / 6, 0, 100)
    }

    if (age < 13) this.notice(p, age < 3 ? NOTICE.baby : NOTICE.child)
  }

  private lost(p: Person) {
    for (const id of p.alone!.asked) {
      const passer = this.w.people[id]

      if (passer?.alive)
        this.city.remember(
          passer,
          `The baby I walked past died. ${p.name}. The note said ${p.name}.`,
          10,
          [p.id],
          'Next time I stop. Whatever it costs, I stop.',
        )
    }

    this.simulation.die(p, 'alone')
  }

  /** One person at a time gets the chance to stop. */
  private notice(p: Person, chance: number) {
    const people = this.city.living()

    if (people.some((o) => o.waiting.some((t) => t.type === 'foundling' && t.child === p.id))) return

    const passer = people.find(
      (o) =>
        o.place === p.place &&
        awake(o) &&
        this.city.isAdult(o) &&
        o.waiting.length < 4 &&
        !p.alone!.asked.includes(o.id) &&
        this.city.random() < chance,
    )

    if (passer) this.ask(p, passer, false)
  }

  ask(p: Person, passer: Person, asked: boolean) {
    p.alone?.asked.push(passer.id)
    this.simulation.give(passer, { type: 'foundling', child: p.id, asked })
  }

  /** They have somebody now. */
  found(p: Person) {
    p.alone = null
    p.health = Math.max(p.health, 45)
    p.needs.food = Math.max(p.needs.food, 50)
    p.overdueRent = 0
    this.simulation.start(p, 'rest', 'Warm, and fed, and safe', p.home, 120)
  }

  daily(p: Person) {
    if (p.alone && this.city.ageOf(p) >= 3) p.alone.asked = []
    if (p.trust) this.trust(p)
  }

  private trust(p: Person) {
    const trust = p.trust!
    const guardian = p.guardian ? this.w.people[p.guardian] : undefined

    if (this.city.isAdult(p)) return this.unlock(p)
    if (!guardian?.alive) return

    if (!trust.found) {
      if (this.city.random() < FIND_TRUST) this.discover(p, guardian)

      return
    }

    if (Math.floor(this.w.time / DAY) % 7 === 0)
      this.city.transfer(
        trustOf(p.id),
        bankOf(guardian.id),
        Math.min(ALLOWANCE, this.city.balance(trustOf(p.id))),
        `allowance for looking after ${p.name}`,
      )
  }

  private discover(p: Person, guardian: Person) {
    const trust = p.trust!
    const amount = this.city.balance(trustOf(p.id))

    trust.found = true
    this.city.remember(
      guardian,
      `${p.name} has a trust fund: ${amount} handsels, locked until they’re eighteen. ${trust.story}`.trim(),
      9,
      [p.id],
      'You never know who you’ve let in the door.',
    )
    this.city.tell(
      'money',
      [guardian.id, p.id],
      `${guardian.name} finds out who ${p.name} is`,
      `${CLUE_TEXT[trust.clue]} There are ${amount} handsels in ${p.name}’s name, and nobody can touch the bulk of it until they turn eighteen.${trust.story ? ` “${trust.story}”` : ''}`,
      5,
    )
  }

  private unlock(p: Person) {
    const amount = this.city.balance(trustOf(p.id))

    this.city.transfer(trustOf(p.id), bankOf(p.id), amount, 'their trust fund')
    p.trust = null

    if (!amount) return

    this.city.remember(
      p,
      `The bank says ${amount} handsels were left for me before I could walk.`,
      10,
      [],
      'Somebody thought about me before I knew anyone.',
    )
    this.city.tell(
      'money',
      [p.id],
      `${p.name} comes into money`,
      `${amount} handsels, put away when ${p.name} was a baby. The letter doesn’t say who by.`,
      5,
    )
  }

  /** An ordinary stretch of a baby's day. */
  babyDay(p: Person) {
    if (p.alone) return this.simulation.start(p, 'idle', 'Crying, wrapped in a blanket', p.home, 60)

    if (p.needs.food < 60) {
      this.simulation.feedBaby(p)

      return this.simulation.start(p, 'eat', 'Having some milk', p.home, 30)
    }

    const hour = hourOf(this.w.time)

    if (hour < 7 || hour >= 19 || p.needs.rest < 50 || this.city.random() < 0.4)
      return this.simulation.start(p, 'sleep', 'Fast asleep', p.home, 120)

    this.simulation.start(
      p,
      'idle',
      this.city.pick(['Chewing on a spoon', 'Learning to stand up', 'Laughing at nothing', 'Pulling socks off']),
      p.home,
      60,
    )
  }

  /** Game time until a baby with nobody dies. */
  until(p: Person) {
    return p.alone && this.w.time - p.born < 3 * YEAR ? p.alone.since + BABY_DAYS * DAY : null
  }
}
