import {
  ASKS_MAX,
  ASKS_PER_PERSON,
  ASK_DAYS,
  KINSHIPS,
  YOUNGER,
  familySide,
  type AskView,
  type NewLife,
  type TieAs,
} from '@singularity/shared'
import type { Arrivals } from './arrivals.ts'
import type { Simulation } from '../game/sim.ts'
import { Sorry } from '../../sorry.ts'
import { wordFor, type Ties } from './ties.ts'
import type { Ask, City, Person } from '../game/world.ts'

const WAIT = ASK_DAYS * 24 * 60 * 60_000

interface Options {
  city: City
  simulation: Simulation
  arrivals: Arrivals
  ties: Ties
  /** The real time. */
  now: () => number
}

/** Questions between handlers about who their characters can be to each other. */
export class Asks {
  private readonly city: City
  private readonly simulation: Simulation
  private readonly arrivals: Arrivals
  private readonly ties: Ties
  private readonly now: () => number

  constructor({ city, simulation, arrivals, ties, now }: Options) {
    this.city = city
    this.simulation = simulation
    this.arrivals = arrivals
    this.ties = ties
    this.now = now
  }

  private get list() {
    return (this.city.state.asks ??= [])
  }

  /** Asks whether two characters who already live here can be family or friends. */
  ask(handler: string, mine: Person, theirs: Person, as: TieAs) {
    if (!Object.hasOwn(KINSHIPS, as)) throw new Sorry('Pick what they’d be to each other.')
    if (!theirs.handler || theirs.handler === handler) throw new Sorry(`There’s nobody to ask about ${theirs.name}.`)

    this.tidy()
    this.ties.check(mine, theirs, as)
    this.checkRepeats(mine, theirs)
    this.checkRoom(handler, [theirs])
    this.add({ from: handler, mine: mine.id, theirs: theirs.id, as })

    return `We’ve asked. You’ll hear back once ${theirs.name}’s handler decides.`
  }

  /** Brings someone new in, and asks about everyone they know who belongs to another handler. */
  arrive(handler: string, life: NewLife): { born: Person | null; message: string } {
    this.tidy()

    const { guardian, ties } = this.arrivals.prepare(handler, life)

    if (guardian && this.arrivals.isOthers(handler, guardian)) {
      if (this.list.some((a) => a.from === handler && a.life && a.theirs === guardian.id && (!a.answer || a.answer === 'no')))
        throw new Sorry(`You’ve already asked about ${guardian.name} this week. Pick someone else for now.`)

      this.checkRoom(handler, [guardian])
      this.add({ from: handler, mine: null, theirs: guardian.id, as: YOUNGER[life.guardian!.as], life })

      return {
        born: null,
        message: `We’ve asked. ${life.name} will arrive once ${guardian.name}’s handler says yes.`,
      }
    }

    const others = ties.filter((t) => this.arrivals.isOthers(handler, t.to))

    this.checkRoom(
      handler,
      others.map((t) => t.to),
    )

    return this.bring(handler, life)
  }

  answer(handler: string, id: number, yes: boolean) {
    this.tidy()

    const ask = this.list.find((a) => a.id === id && this.city.state.people[a.theirs]?.handler === handler)

    if (!ask || ask.answer) throw new Sorry('That question isn’t waiting any more.')

    ask.at = this.now()
    ask.answer = yes ? 'yes' : 'no'
    if (!yes) return 'You said no. We’ll let them know.'

    try {
      return this.agree(ask)
    } catch (e) {
      if (!(e instanceof Sorry)) throw e

      ask.problem = e.message
      throw new Sorry('That can’t happen any more. We’ll let the other handler know why.')
    }
  }

  /** Takes a question back, or puts its answer away. */
  dismiss(handler: string, id: number) {
    const ask = this.mine(handler, id)

    if (ask.answer === 'no') ask.hidden = true
    else this.city.state.asks = this.list.filter((a) => a !== ask)

    return ask.answer ? null : 'You’ve taken that back.'
  }

  /** The character someone made, when they couldn't arrive the first time. */
  draft(handler: string, id: number): NewLife {
    const { life, answer, problem } = this.mine(handler, id)

    if (!life || !answer || (answer === 'yes' && !problem)) throw new Sorry('There’s nothing to change there.')

    return { ...life, guardian: null }
  }

  /** Closes questions nobody answered, and forgets old ones. */
  tidy() {
    const { people } = this.city.state
    const now = this.now()

    for (const a of this.list) {
      if (a.answer || now - a.at < WAIT) continue

      a.answer = 'late'
      a.at = now
    }

    for (const a of this.list)
      if (!a.answer && a.life && people[a.theirs] && !people[a.theirs]!.alive) {
        a.answer = 'late'
        a.problem = `${people[a.theirs]!.name} died before you got an answer.`
      }

    this.city.state.asks = this.list.filter(
      (a) =>
        now - a.at < WAIT &&
        people[a.theirs] &&
        (a.answer || ((a.life || people[a.mine!]?.alive) && people[a.theirs]!.alive)),
    )
  }

  /** Everything waiting for this handler, and everything they've asked. */
  seenBy(handler: string): AskView[] {
    const { people } = this.city.state

    return this.list.flatMap((a) => {
      const theirs = people[a.theirs]
      const mine = a.mine ? people[a.mine] : null
      const incoming = theirs?.handler === handler

      if (!theirs || (!mine && !a.life) || (incoming ? a.answer : a.from !== handler || a.hidden)) return []

      const { name, pronoun } = mine ?? a.life!

      return {
        id: a.id,
        incoming,
        who: { id: a.mine, name, age: mine ? this.city.ageOf(mine) : a.life!.age },
        with: { id: theirs.id, name: theirs.name },
        word: wordFor(a.as, pronoun),
        newcomer: a.life ? { look: a.life.look, outfit: a.life.outfit } : null,
        state: a.answer ?? 'waiting',
        problem: incoming ? null : (a.problem ?? null),
      }
    })
  }

  private mine(handler: string, id: number) {
    const ask = this.list.find((a) => a.id === id && a.from === handler && !a.hidden)

    if (!ask) throw new Sorry('That question has already gone.')

    return ask
  }

  private agree(ask: Ask) {
    const { people } = this.city.state
    const theirs = people[ask.theirs]!

    if (ask.life) {
      const { born } = this.bring(ask.from, ask.life, theirs.id)

      ask.mine = born.id
      delete ask.life

      return `${born.name} is here. ${theirs.name} has someone to look after now.`
    }

    const mine = people[ask.mine!]!

    this.ties.check(mine, theirs, ask.as)
    this.ties.meet(mine, theirs, ask.as)
    this.offerHome(mine, theirs, ask.as)

    return ask.as === 'friend'
      ? `${theirs.name} and ${mine.name} are friends now.`
      : `${mine.name} is ${theirs.name}’s ${wordFor(ask.as, mine.pronoun)} now.`
  }

  private bring(handler: string, life: NewLife, agreed?: string) {
    const { person, toAsk } = this.arrivals.create(handler, life, agreed)

    for (const { to, as } of toAsk) this.add({ from: handler, mine: person.id, theirs: to.id, as })

    const start = !person.alone
      ? `${person.name} is in Saltmere now. The rest is up to them.`
      : this.city.ageOf(person) < 3
        ? `${person.name} is out there, waiting for someone to stop.`
        : `${person.name} is on their own now. Watch over them.`

    return {
      born: person,
      message: toAsk.length ? `${start} We’ve asked about ${toAsk.map((t) => t.to.name).join(' and ')}.` : start,
    }
  }

  /** Lets a grown-up who's just found family decide whether to take in a child with nobody. */
  private offerHome(mine: Person, theirs: Person, as: TieAs) {
    const side = familySide(as)

    if (!side) return

    const [elder, child] = side.elder ? [mine, theirs] : [theirs, mine]

    if (child.alone) this.simulation.give(elder, { type: 'orphan', child: child.id })
  }

  private checkRepeats(mine: Person, theirs: Person) {
    for (const a of this.list) {
      if (a.answer === 'yes' || a.answer === 'late') continue

      if (a.mine === mine.id && a.theirs === theirs.id)
        throw new Sorry(
          a.answer
            ? `${theirs.name}’s handler said no. Give it a week before you ask again.`
            : `You’ve already asked about ${mine.name} and ${theirs.name}.`,
        )
      if (a.mine === theirs.id && a.theirs === mine.id && !a.answer)
        throw new Sorry(`${theirs.name}’s handler has already asked you. Have a look at your questions.`)
    }
  }

  private checkRoom(handler: string, about: Person[]) {
    const waiting = this.list.filter((a) => !a.answer)

    if (about.length && waiting.filter((a) => a.from === handler).length + about.length > ASKS_MAX)
      throw new Sorry(`You can have ${ASKS_MAX} questions waiting at once. Take one back, or wait for an answer.`)

    for (const p of about)
      if (waiting.filter((a) => a.theirs === p.id).length >= ASKS_PER_PERSON)
        throw new Sorry(`A lot of people are already asking about ${p.name}. Try again in a few days.`)
  }

  private add(ask: Omit<Ask, 'id' | 'at' | 'answer'>) {
    this.list.push({ ...ask, id: this.city.state.nextId++, at: this.now(), answer: null })
  }
}
