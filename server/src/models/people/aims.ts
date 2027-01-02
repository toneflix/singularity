import type { AimGlance } from '@singularity/shared'
import { DAY, HOMES, priceFrom } from '@singularity/shared'
import { JOBS } from './jobs.ts'
import { bankOf, clamp, hasMind, savingsOf, shape, type Aim, type City, type Person } from '../game/world.ts'

type Wanted = Omit<Aim, 'since' | 'doneAt' | 'from'>

const FIRST: Record<string, Wanted> = {
  ada: { kind: 'save', text: 'A real bakery, with a door and a bell', target: 1200 },
  sami: { kind: 'bond', text: 'Find out who Mei is always writing about', target: 75, to: 'mei' },
  tomas: { kind: 'vehicle', text: 'A boat of his own', target: priceFrom('motorboat'), model: 'motorboat' },
  edda: { kind: 'bond', text: 'Find someone who deserves Harbour Row', target: 75, to: 'ada' },
  mei: { kind: 'save', text: 'Enough put by to start again in Orefall', target: 400 },
  raj: { kind: 'mayor', text: 'Become mayor of Saltmere', target: 1 },
  iris: { kind: 'mayor', text: 'Beat Raj to City Hall', target: 1 },
  kofi: { kind: 'bond', text: 'Teach Sami how the pumps work', target: 80, to: 'sami' },
  nia: { kind: 'job', text: 'Make foreman before thirty', target: 1, job: 'foreman' },
  joss: { kind: 'bond', text: 'Say more than hello to Nia', target: 65, to: 'nia' },
}

const LATER = [
  { text: 'A room with a view of the water', target: 700 },
  { text: 'A proper party, with a band', target: 500 },
  { text: 'Something to fall back on', target: 900 },
]

const ON_WHEELS: Wanted[] = [
  { kind: 'vehicle', text: 'A scooter, and nobody else’s timetable', target: priceFrom('scooter'), model: 'scooter' },
  { kind: 'vehicle', text: 'A car with the windows down', target: priceFrom('runabout'), model: 'runabout' },
  { kind: 'vehicle', text: 'A boat with a silly name', target: priceFrom('motorboat'), model: 'motorboat' },
]

/** What a first home of their own costs most people. */
const HOME_PRICE = HOMES.flat.price

/** What people keep in the bank for rent and food before they put anything aside. */
const RAINY_DAY = 200
const DAYS_TO_ENJOY_IT = 6

/** What each person is trying to do with their life, and how it's going. */
export class Aims {
  private readonly city: City

  constructor(city: City) {
    this.city = city
    for (const p of city.living()) if (p.aim === undefined && FIRST[p.id]) this.give(p, FIRST[p.id]!)
  }

  private get w() {
    return this.city.state
  }

  private give(p: Person, a: Wanted) {
    p.aim = {
      ...a,
      since: this.w.time,
      doneAt: null,
      ...(a.to ? { from: p.relationships[a.to]?.closeness ?? 0 } : {}),
    }
  }

  saved(p: Person) {
    return this.city.balance(savingsOf(p.id))
  }

  /** What someone has put by for a home or a vehicle. */
  savedFor(p: Person, kind: 'home' | 'vehicle') {
    return p.aim?.kind === kind ? this.saved(p) : 0
  }

  /** Puts those savings back in the bank, ready to spend. */
  release(p: Person, kind: 'home' | 'vehicle') {
    this.city.transfer(savingsOf(p.id), bankOf(p.id), this.savedFor(p, kind), `savings for a ${kind}`)
  }

  private ownsHome(p: Person) {
    return (this.w.homes ?? []).some((h) => h.owner === p.id && h.id === p.address)
  }

  private owns(p: Person, model: Aim['model']) {
    return (this.w.vehicles ?? []).some((v) => v.owner === p.id && v.model === model)
  }

  progress(p: Person) {
    const a = p.aim

    if (!a) return 0
    if (a.doneAt !== null) return 1

    switch (a.kind) {
      case 'save':
        return clamp(this.saved(p) / a.target, 0, 1)
      case 'home':
        return this.ownsHome(p) ? 1 : clamp(this.saved(p) / a.target, 0, 0.99)
      case 'vehicle':
        return this.owns(p, a.model) ? 1 : clamp(this.saved(p) / a.target, 0, 0.99)
      case 'mayor':
        return this.w.mayor === p.id ? 1 : 0
      case 'job':
        return p.job === a.job ? 1 : 0
      case 'bond': {
        const from = Math.min(a.from ?? 0, a.target - 1)

        return clamp(((p.relationships[a.to!]?.closeness ?? 0) - from) / (a.target - from), 0, 1)
      }
    }
  }

  glance(p: Person): AimGlance | null {
    const a = p.aim

    if (!a) return null

    const name = a.to ? this.city.nameOf(a.to) : ''
    const detail =
      a.doneAt !== null
        ? 'Done it.'
        : {
            save: `${this.saved(p)} of ${a.target} handsels put by`,
            home: `${this.saved(p)} of ${a.target} handsels put by`,
            vehicle: `${this.saved(p)} of ${a.target} handsels put by`,
            mayor: this.w.mayor ? `${this.city.nameOf(this.w.mayor)} has the job for now` : 'Nobody’s mayor yet',
            job: a.job ? `Needs to become ${JOBS[a.job].title}` : '',
            bond: `It depends on how things go with ${name}`,
          }[a.kind]

    return { text: a.text, progress: this.progress(p), detail, done: a.doneAt !== null }
  }

  /** How much someone could put aside today without going short. */
  spare(p: Person) {
    const a = p.aim

    if (!a || !['save', 'home', 'vehicle'].includes(a.kind) || a.doneAt !== null || p.overdueRent) return 0

    return Math.max(
      0,
      Math.min(a.target - this.saved(p), Math.floor((this.city.balance(bankOf(p.id)) - RAINY_DAY) * 0.5)),
    )
  }

  putAside(p: Person, amount: number) {
    if (amount > this.spare(p) || !this.city.transfer(bankOf(p.id), savingsOf(p.id), amount, 'put aside')) return false
    p.needs.calm = clamp(p.needs.calm + 6, 0, 100)
    this.city.remember(p, `I put ${amount} aside. ${this.saved(p)} so far.`, 4)

    return true
  }

  /** Takes money back out of savings because today matters more. */
  dipIn(p: Person, amount: number) {
    if (!this.city.transfer(savingsOf(p.id), bankOf(p.id), amount, 'taken out of savings')) return false
    this.city.remember(
      p,
      `I had to take ${amount} out of what I’d saved.`,
      7,
      [],
      'Every time I get close, something needs paying for.',
    )
    this.city.tell(
      'money',
      [p.id],
      `${p.name} breaks into the savings`,
      `${amount} handsels, gone from “${p.aim?.text ?? 'one day'}”.`,
      3,
    )

    return true
  }

  /** Once a day: see who has got there, and give people without an aim something to want. */
  daily() {
    for (const p of this.city.living()) {
      if (!hasMind(p) || this.city.ageOf(p) < 3) continue

      const a = p.aim

      if (!a || (a.doneAt !== null && this.w.time - a.doneAt > DAYS_TO_ENJOY_IT * DAY)) this.give(p, this.next(p))
      else if (a.to && !this.w.people[a.to]?.alive) this.lose(p, a)
      else if (a.doneAt === null && this.progress(p) >= 1) this.finish(p, a)
    }
  }

  private next(p: Person): Wanted {
    const friend = Object.values(p.relationships)
      .filter((r) => this.w.people[r.id]?.alive && r.closeness > 5 && r.closeness < 70)
      .sort((a, b) => b.closeness - a.closeness)[0]

    if (friend && (!this.city.isAdult(p) || this.city.random() < p.traits.kind * 0.7))
      return { kind: 'bond', text: `Really get to know ${this.city.nameOf(friend.id)}`, target: 85, to: friend.id }

    if (this.city.isAdult(p) && !this.ownsHome(p) && this.city.random() < 0.6)
      return { kind: 'home', text: 'A front door of their own', target: HOME_PRICE }

    const rides = ON_WHEELS.filter((a) => !this.owns(p, a.model))

    if (this.city.isAdult(p) && rides.length && this.city.random() < 0.5) return this.city.pick(rides)

    return { kind: 'save', ...this.city.pick(LATER) }
  }

  private lose(p: Person, a: Aim) {
    this.city.remember(
      p,
      `I wanted to “${a.text}”. I left it too late.`,
      9,
      [],
      'I won’t leave things until later again.',
    )
    p.aim = null
  }

  private finish(p: Person, a: Aim) {
    a.doneAt = this.w.time
    if (a.kind === 'home' || a.kind === 'vehicle') this.release(p, a.kind)
    if (a.kind === 'save') this.city.transfer(savingsOf(p.id), 'city', this.saved(p), a.text.toLowerCase())
    p.needs.calm = clamp(p.needs.calm + 40, 0, 100)
    shape(p, 'bold', 0.04)
    this.city.remember(p, `I did it. ${a.text}.`, 10, a.to ? [a.to] : [], `I said I would, and I did. ${a.text}.`)
    this.city.confide(
      'feeling',
      'change',
      [p.id, ...(a.to ? [a.to] : [])],
      `${p.name} did it`,
      `${a.text}. It took ${Math.max(1, Math.round((this.w.time - a.since) / DAY))} days.`,
      5,
    )
  }
}
