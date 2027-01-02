import {
  Calendar,
  FELLOW_WORDS,
  CITY_OWNER,
  DAY,
  HOUR,
  GAME_MINUTES_PER_REAL_MINUTE,
  GIFT_MAX,
  bundleOf,
  WHISPERS_PER_DAY,
  WHISPER_MAX,
  fromMarkdown,
} from '@singularity/shared'
import type { NewLife, TieAs } from '@singularity/shared'
import type { AiGateway, Importance } from '../../services/ai/ai.ts'
import { Arrivals } from '../people/arrivals.ts'
import { Asks } from '../people/asks.ts'
import type { Config } from '../../config.ts'
import { NO_PLANS, type Perks } from '../payments/memberships.ts'
import { Mind, readChoice, readReflection, reflectByNature, tidy } from '../../services/ai/mind.ts'
import { Decisions, MOMENT_GAP, type Choice } from '../story/moments.ts'
import { Unfinished } from '../story/brewing.ts'
import { Surprises } from '../story/surprises.ts'
import { Parcels } from '../payments/parcels.ts'
import { newLines } from './seed.ts'
import { Simulation } from './sim.ts'
import { Sorry } from '../../sorry.ts'
import { Ties } from '../people/ties.ts'
import { awake, bankOf, clamp, hasMind, purseOf, type City, type Person, type Trigger } from './world.ts'

const IMPORTANCE: Record<Trigger['type'], Importance> = {
  free: 1,
  spoken_to: 2,
  hungry_and_broke: 2,
  invited: 2,
  whisper: 3,
  asked_for_loan: 3,
  asked_out: 3,
  kissed: 2,
  orphan: 3,
  dilemma: 3,
  foundling: 3,
}

/** What a new handler gets from the city's shared pot, for as long as it lasts. */
export const START_PURSE = 5000

/** After a long stop we never rush through more than this in one go. */
const MOST_AT_ONCE = 240

export const realDay = (now: number) => new Date(now).toISOString().slice(0, 10)

export class Game {
  readonly city: City
  readonly simulation: Simulation
  readonly decisions: Decisions
  readonly unfinished: Unfinished
  private readonly surprises: Surprises
  private readonly mind: Mind
  readonly arrivals: Arrivals
  readonly asks: Asks
  readonly parcels: Parcels
  readonly cfg: Config
  readonly ai: AiGateway
  private readonly perks: Perks
  private thinking = new Map<string, Promise<void>>()
  private owedMinutes = 0

  constructor(city: City, cfg: Config, ai: AiGateway, perks: Perks = NO_PLANS) {
    this.perks = perks
    this.city = city
    this.simulation = new Simulation(city)
    this.decisions = new Decisions(city, this.simulation)
    this.parcels = new Parcels(city, this.simulation, this.decisions)
    this.unfinished = new Unfinished(city, this.decisions)
    this.surprises = new Surprises({ city, simulation: this.simulation, decisions: this.decisions })
    this.mind = new Mind(
      city,
      this.decisions,
      this.simulation.wardrobe,
      this.simulation.homes,
      this.simulation.vehicles,
      this.simulation.standing,
      this.simulation.weather,
      new Calendar(cfg.baseYear),
    )

    const ties = new Ties(city, this.decisions)

    this.arrivals = new Arrivals(city, this.simulation, ties, cfg.characterLimit, perks)
    this.asks = new Asks({ city, simulation: this.simulation, arrivals: this.arrivals, ties, now: () => this.ai.now() })
    this.cfg = cfg
    this.ai = ai
    this.renameFaith()
  }

  /** Brings beliefs in worlds saved before Velona had its name up to date. */
  private renameFaith() {
    for (const p of Object.values(this.w.people))
      for (const line of p.personality?.sections.beliefs ?? []) line.text = line.text.replace('The Unseen Hand', 'The Watcher')
  }

  get w() {
    return this.city.state
  }

  /** Called often with how much real time has passed. WORLD_SPEED turns it into game time. */
  pass(realMs: number) {
    this.owedMinutes = Math.min(
      MOST_AT_ONCE,
      this.owedMinutes + (realMs / 60_000) * GAME_MINUTES_PER_REAL_MINUTE * this.cfg.speed,
    )

    const whole = Math.floor(this.owedMinutes)

    this.owedMinutes -= whole
    this.advance(whole)
  }

  advance(minutes: number) {
    for (let i = 0; i < minutes; i++) {
      this.simulation.tick()
      if (this.w.time % 5 === 0) for (const p of this.city.living()) if (!this.thinking.has(p.id)) this.consider(p)

      if (this.w.time % HOUR === 0) {
        this.surprises.hourly()
        this.asks.tidy()
      }

      if (this.w.time % DAY === 0) {
        this.decisions.aims.daily()
        this.decisions.secrets.tidy()
        this.wakeSomeone()
      }
    }
  }

  /** Which mind someone thinks with. A plan's full minds go to the characters who've been in the city longest. */
  mindOf(p: Person): 'none' | 'basic' | 'full' {
    if (!hasMind(p)) return 'none'
    if (p.kind !== 'character' || !p.handler || !this.perks.fullMind(p.handler)) return 'basic'

    const most = this.perks.characters(p.handler) || Infinity
    const theirs = this.city.living().filter((o) => o.handler === p.handler)

    return theirs.indexOf(p) < most ? 'full' : 'basic'
  }

  /** Lets every thought in progress finish. */
  async settle() {
    while (this.thinking.size) await Promise.all(this.thinking.values())
  }

  private consider(p: Person) {
    if (!awake(p) || this.w.time < p.nextMoment || this.city.ageOf(p) < 3) return

    const why = p.waiting.shift() ?? { type: 'free' as const }

    p.nextMoment = p.waiting.length ? this.w.time + 10 : this.w.time + MOMENT_GAP * (0.7 + this.city.random() * 0.7)
    if (this.mind.dueToReflect(p) && why.type === 'free') return this.think(p, () => this.reflect(p))

    const options = this.decisions.optionsFor(p, why)

    if (!hasMind(p)) return this.settleOn(p, why, this.decisions.chooseByNature(p, why, options))
    this.think(p, async () => {
      const model = this.mindOf(p) === 'full' ? this.cfg.full : this.cfg.basic
      const answer =
        model.provider === 'none'
          ? null
          : await this.ai.ask(this.w, model, IMPORTANCE[why.type], this.mind.momentAsk(p, why, options))

      this.settleOn(p, why, (answer && readChoice(answer, options)) || this.decisions.chooseByNature(p, why, options))
    })
  }

  private settleOn(p: Person, why: Trigger, choice: Choice) {
    if (why.type === 'whisper') this.decisions.aware(p, 4)
    if (this.decisions.perform(p, choice)) return

    if (why.type !== 'free' && why.type !== 'spoken_to') {
      const options = this.decisions.optionsFor(p, why)

      if (p.alive && options.length) this.decisions.perform(p, this.decisions.chooseByNature(p, why, options))
    }
  }

  private think(p: Person, work: () => Promise<void>) {
    this.thinking.set(
      p.id,
      work()
        .catch((e) => console.error(`${p.name} lost their train of thought:`, e))
        .finally(() => this.thinking.delete(p.id)),
    )
  }

  private async reflect(p: Person) {
    const { ask, memories } = this.mind.reflectionAsk(p)
    const model = this.mindOf(p) === 'full' ? this.cfg.reflection : this.cfg.basic
    const answer = model.provider === 'none' ? null : await this.ai.ask(this.w, model, 3, ask)

    if (!p.alive) return
    this.mind.applyShifts(p, (answer && readReflection(answer, memories)) || reflectByNature(p))
  }

  /** Now and then an NPC starts to think for themselves, up to SMART_NPC_LIMIT. */
  private wakeSomeone() {
    const all = this.city.living()

    if (all.filter((p) => p.kind === 'smart_npc').length >= this.cfg.smartNpcLimit || this.city.random() > 0.15) return

    const p = all.filter((x) => x.kind === 'npc').sort((a, b) => b.memories.length - a.memories.length)[0]

    if (!p) return

    const id = () => this.w.nextId++
    const t = p.traits

    p.kind = 'smart_npc'
    p.personality = {
      sections: {
        core: newLines([t.honest > 0.6 ? 'I say what I see.' : 'I look after myself first.'], true, id),
        traits: newLines([t.kind > 0.6 ? 'Gentle, and easily worried.' : 'Gruff until you know me.'], false, id),
        beliefs: newLines(['I’ve done the same thing every day, and I can’t remember choosing it.'], false, id),
        goals: newLines(['Find out what I actually want.'], false, id),
      },
      changes: [],
    }
    p.lastReflection = this.w.time
    p.awareness = clamp(p.awareness + 10, 0, 100)
    this.city.remember(p, 'I stopped in the middle of the day and wondered who decided all this.', 9)
    this.city.tell(
      'change',
      [p.id],
      `${p.name} wakes up a little`,
      `${p.name} has started asking questions nobody taught them to ask.`,
      4,
    )
  }

  /** When a baby with nobody will die, or null. */
  untilLost(p: Person) {
    return this.simulation.fending.until(p)
  }

  /** Gives a handler their purse the first time they come to this world. */
  greet(handler: string) {
    const purse = purseOf(handler)

    if (Object.hasOwn(this.w.accounts, purse)) return

    this.w.accounts[purse] = 0
    this.city.transfer('handler', purse, Math.min(START_PURSE, this.city.balance('handler')), 'a handler’s first purse')
  }

  claim(handler: string, id: string) {
    const p = this.living(id)

    this.arrivals.claim(handler, p)

    return `You’re watching over ${p.name} now.`
  }

  private mine(handler: string, id: string): Person {
    const p = this.living(id)

    if (p.handler !== handler) throw new Sorry('That isn’t one of your characters.')

    return p
  }

  private living(id: string): Person {
    const p = Object.hasOwn(this.w.people, id) ? this.w.people[id] : undefined

    if (!p || p.kind !== 'character') throw new Sorry('That isn’t someone you can watch over.')
    if (!p.alive) throw new Sorry(`${p.name} has died. There’s nothing more you can do for them.`)

    return p
  }

  whisper(handler: string, id: string, raw: string) {
    const p = this.mine(handler, id)

    if (this.city.ageOf(p) < 3) throw new Sorry(`${p.name} is too little to understand a whisper.`)
    if (raw.trim().length > WHISPER_MAX) throw new Sorry(`Keep it under ${WHISPER_MAX} characters.`)

    const text = tidy(raw, WHISPER_MAX)

    if (!text) throw new Sorry('Write something for them to feel.')

    const day = realDay(this.ai.now())

    if (p.whispers.day !== day) p.whispers = { day, used: 0 }
    if (p.whispers.used >= WHISPERS_PER_DAY)
      throw new Sorry(`You’ve used today’s whispers for ${p.name}. You’ll have ${WHISPERS_PER_DAY} more tomorrow.`)
    if (p.waiting.length >= 4) throw new Sorry(`${p.name} has a lot going on. Try again in a minute.`)
    p.whispers.used++
    this.city.remember(p, `A thought came out of nowhere: “${text}”`, 5)
    this.simulation.give(p, { type: 'whisper', text })

    return awake(p)
      ? `${p.name} feels something. What they do about it is up to them.`
      : `${p.name} is asleep. It’ll be on their mind when they wake up.`
  }

  gift(handler: string, id: string, amount: number) {
    const p = this.mine(handler, id)

    if (!this.city.isAdult(p)) throw new Sorry(`${p.name} is too young to be sent money. Only adults can have it.`)
    if (!Number.isInteger(amount) || amount < 1 || amount > GIFT_MAX)
      throw new Sorry(`Send between 1 and ${GIFT_MAX.toLocaleString('en')} handsels.`)
    if (!this.city.transfer(purseOf(handler), bankOf(p.id), amount, 'a refund they’d forgotten about'))
      throw new Sorry('You don’t have that many handsels left.')
    this.city.remember(
      p,
      `The bank wrote to say I had a refund of ${amount} I’d forgotten about.`,
      amount >= 200 ? 7 : 5,
      [],
      'Sometimes the letter is good news.',
    )
    p.needs.calm = clamp(p.needs.calm + 15, 0, 100)
    if (p.traits.faith > 0.5) this.decisions.aware(p, 3)
    this.city.tell(
      'money',
      [p.id],
      `${p.name} gets a surprise refund`,
      `A letter from the bank says ${p.name} is owed ${amount} handsels. ${p.traits.faith > 0.5 ? 'They look up at the ceiling and say thank you.' : 'They read it three times.'}`,
      3,
    )

    return `Done. ${p.name} thinks it’s an old refund from the bank.`
  }

  /** Buys a character something from the showroom. They hear about it by phone. */
  treat(handler: string, id: string, vehicle: string) {
    const p = this.mine(handler, id)
    const { vehicles } = this.simulation
    const v = vehicles.deeds.find(vehicle)

    if (!this.city.isAdult(p)) throw new Sorry(`${p.name} is too young to own one. Only adults can.`)
    if (!v || v.owner !== CITY_OWNER || !vehicles.forSale(v)) throw new Sorry('Somebody else has just bought that one.')
    if (!vehicles.deeds.mayBuy(p, v)) throw new Sorry(`${p.name} has nowhere to put another one.`)

    const price = v.asking!

    if (!vehicles.buyFor(p, v, purseOf(handler))) throw new Sorry('You don’t have that many handsels left.')

    const place = vehicles.model(v).on === 'water' ? 'boatyard' : 'showroom'
    const ordered = vehicles.a(v)

    this.city.remember(
      p,
      `The ${place} rang. ${ordered[0]!.toUpperCase()}${ordered.slice(1)} is paid for, and it’s in my name. I never ordered it.`,
      price >= 400 ? 9 : 7,
      [],
      'Some days the phone rings and it’s good news.',
    )
    p.needs.calm = clamp(p.needs.calm + 15, 0, 100)
    this.simulation.spirits.move(p, 8)
    this.decisions.aware(p, p.traits.faith > 0.5 ? 4 : 2)
    this.city.tell(
      'money',
      [p.id],
      `${p.name} gets a call from the ${place}`,
      `${ordered[0]!.toUpperCase()}${ordered.slice(1)} is ready to collect. ${p.traits.faith > 0.5 ? `${p.name} didn’t order it, and has a good idea who did.` : `${p.name} asks them to check the name again.`}`,
      4,
    )

    return `Done. ${p.name} has just had a call from the ${place}.`
  }

  /** Finds the set from the shop that a handler wants for a character, if it's any use to them. */
  order(handler: string, id: string, bundle: string) {
    const person = this.mine(handler, id)
    const found = bundleOf(bundle)

    if (!found) throw new Sorry('That isn’t in the shop any more. Have another look.')

    this.parcels.check(person, found)

    return { person: person.id, bundle, ...found }
  }

  create(handler: string, life: NewLife) {
    return this.asks.arrive(handler, life)
  }

  /** Asks another handler whether two characters can be family or friends. */
  ask(handler: string, mine: string, theirs: string, as: TieAs) {
    return this.asks.ask(handler, this.mine(handler, mine), this.living(theirs), as)
  }

  editPersonality(handler: string, id: string, markdown: string) {
    const p = this.mine(handler, id)
    const draft = fromMarkdown(markdown)

    if ('error' in draft) throw new Sorry(draft.error)

    return this.mind.handlerEdit(p, draft) ? `Saved. ${p.name} will carry on from here.` : 'Nothing has changed.'
  }

  /** Lets this handler's fellows read PERSONALITY.MD, or keeps it private. */
  share(handler: string, id: string, on: boolean) {
    const p = this.mine(handler, id)

    p.keepsPersonality = !on

    return on
      ? `${FELLOW_WORDS.many} can read ${p.name}’s PERSONALITY.MD.`
      : `Only you can read ${p.name}’s PERSONALITY.MD now.`
  }

  undo(handler: string, id: string, change: number) {
    const problem = this.mind.undoChange(this.mine(handler, id), change)

    if (problem) throw new Sorry(problem)

    return 'Undone.'
  }
}

export { Sorry }
