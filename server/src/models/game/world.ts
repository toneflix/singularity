import type {
  Clue,
  Debt,
  EventKind,
  Home,
  Kind,
  Look,
  Memory,
  Needs,
  NewLife,
  Outfit,
  Owned,
  Personality,
  PlaceId,
  Privacy,
  Pursuit,
  Relationship,
  Skill,
  Sky,
  SpiritsId,
  StandingId,
  StoryEvent,
  Thing,
  TieAs,
  Tribe,
  Vehicle,
  VehicleModelId,
  Riding,
} from '@singularity/shared'

import { YEAR } from '@singularity/shared'

import type { Remark } from '../people/wardrobe.ts'

export interface Traits {
  kind: number
  bold: number
  honest: number
  social: number
  faith: number
  ambition: number
}

export type JobId =
  | 'baker'
  | 'docker'
  | 'foreman'
  | 'engineer'
  | 'water'
  | 'nurse'
  | 'officer'
  | 'teacher'
  | 'clerk'
  | 'grocer'
  | 'barkeep'
  | 'tram'
  | 'courier'
  | 'taxi'
  | 'seller'
  | 'helper'

export type ActivityId = 'waves' | 'swim' | 'surf' | 'volleyball' | 'sandcastle' | 'bonfire' | 'sail'

export interface Doing {
  what: Pursuit
  text: string
  since: number
  until: number
  activity?: ActivityId
  /** Who they're doing it with. */
  with?: string[]
  /** The home they're visiting, by id. */
  host?: string
  /** It's their first outing of the day. */
  fresh?: boolean
}

export interface StoredMemory extends Memory {
  /** What someone might come to believe because of this. Used when no AI is available to reflect. */
  lesson?: string
  /** It was a fight. */
  tense?: boolean
  /** They gave away something of their own. */
  gave?: boolean
}

export type Trigger =
  | { type: 'free' }
  | { type: 'whisper'; text: string }
  | { type: 'spoken_to'; by: string; text: string; tone: Tone; about?: Remark }
  | { type: 'asked_for_loan'; by: string; amount: number; text: string }
  | { type: 'asked_out'; by: string; text: string }
  | { type: 'kissed'; by: string; further: boolean; text: string }
  | { type: 'invited'; by: string; activity: ActivityId; text: string }
  | { type: 'hungry_and_broke' }
  | { type: 'orphan'; child: string }
  | { type: 'foundling'; child: string; asked: boolean }
  | DilemmaTrigger

export type DilemmaName =
  'learned' | 'hurt' | 'exposed' | 'squeezed' | 'purse' | 'rescue' | 'offer' | 'chip_in' | 'accused' | 'sickbed'

/** A hard choice. The fields it doesn't use are left out. */
export interface DilemmaTrigger {
  type: 'dilemma'
  name: DilemmaName
  /** The other person it's about. */
  by: string
  third?: string
  secret?: number
  amount?: number
}

export interface Secret {
  id: number
  owner: string
  /** How the owner would put it. */
  mine: string
  /** How anyone else would put it. */
  theirs: string
  /** How someone could stumble on it, following their name. */
  clue: string
  sort: 'lie' | 'crime' | 'worry'
  /** The people it's about, who'd want to know. */
  hurts: string[]
  knownBy: string[]
  /** What putting it right would cost, and which account it's owed to. */
  owed?: { to: string; amount: number }
  out: boolean
  settled: boolean
}

export interface Aim {
  kind: 'save' | 'home' | 'vehicle' | 'mayor' | 'job' | 'bond'
  text: string
  /** Handsels to save, or the closeness to reach. */
  target: number
  job?: JobId
  model?: VehicleModelId
  to?: string
  /** Closeness when they started. */
  from?: number
  since: number
  doneAt: number | null
}

/** What someone did that the other person won't forget. */
export type Mark = 'helped' | 'let_down' | 'lied_to' | 'forgave' | 'saved' | 'betrayed' | 'stood_by'

export type Tone = 'kind' | 'honest' | 'joke' | 'argue' | 'sorry'

export interface Bond extends Relationship {
  mark?: Mark
}

/** A couple making out, as one of them remembers it. */
export interface Clinch {
  with: string
  at: number
  place: PlaceId
  /** The home they were in, or null when they were out. */
  home: string | null
  /** Whether it went further. */
  further: boolean
}

export interface Person {
  id: string
  name: string
  surname: string
  pronoun: 'she' | 'he' | 'they'
  kind: Kind
  tribe: Tribe
  /** The id of the handler watching over them, if anyone is. */
  handler?: string
  born: number
  /** When they came to the city. */
  arrived: number
  alive: boolean
  /** The part of town they sleep in. */
  home: PlaceId
  /** The home they live in, by id. Empty for a shared room, the children's home or nowhere. */
  address?: string | null
  movedAt?: number
  /** They've had the few things everyone starts out with. */
  furnished?: boolean
  lastFurnished?: number
  lastRearranged?: number
  /** What they came in, or null when they walked. */
  riding?: Riding | null
  job: JobId | null
  guardian: string | null
  place: PlaceId
  doing: Doing
  needs: Needs
  health: number
  traits: Traits
  personality: Personality | null
  /** Their handler doesn't want fellows to read PERSONALITY.MD. */
  keepsPersonality?: boolean
  relationships: Record<string, Bond>
  aim?: Aim | null
  memories: StoredMemory[]
  awareness: number
  thought: string
  bubble: { text: string; at: number } | null
  /** When they next stop and make a real decision. */
  nextMoment: number
  waiting: Trigger[]
  lastReflection: number
  whispers: { day: string; used: number }
  aidDay: number
  overdueRent: number
  look?: Look
  skills?: Skill[]
  wearing?: Outfit
  wardrobe?: Owned[]
  lastShopped?: number
  /** How well dressed the town has seen them lately, from 0 to 1. */
  polish?: number
  standing?: { score: number; id: StandingId }
  /** How wet they are, from 0 to 100. */
  wet?: number
  spirits?: { score: number; id: SpiritsId }
  played?: { activity: ActivityId; at: number }
  /** The last time they made out with someone. */
  embrace?: Clinch
  /** The last thing they commented on, for each person. */
  remarked?: Record<string, string>
  /** Set while someone under 18 has nobody. */
  alone?: Alone | null
  trust?: Trust | null
}

export interface Alone {
  since: number
  /** Who has already been given the chance to help. */
  asked: string[]
}

export interface Trust {
  clue: Clue
  story: string
  found: boolean
}

export interface LedgerRow {
  id: number
  at: number
  from: string
  to: string
  amount: number
  reason: string
}

/** A question from one handler to another about their characters. */
export interface Ask {
  id: number
  /** The handler who asked. */
  from: string
  /** Their character, or null while they're waiting to be born. */
  mine: string | null
  theirs: string
  /** What `mine` would be to `theirs`. */
  as: TieAs
  /** Someone who'll arrive if the answer is yes. */
  life?: NewLife
  /** When it was asked or answered, in real time. */
  at: number
  answer: 'yes' | 'no' | 'late' | null
  /** Why it couldn't happen after all. */
  problem?: string
  /** The handler who asked has put the answer away. */
  hidden?: boolean
}

export interface WeatherState {
  seed: number
  /** A storm nobody saw coming lasts until this time. */
  stormUntil: number
  /** The last sky people heard about. */
  told: Sky
}

export interface World {
  version: 1
  id: string
  time: number
  seed: number
  nextId: number
  people: Record<string, Person>
  accounts: Record<string, number>
  supply: number
  debts: Debt[]
  homes?: Home[]
  things?: Thing[]
  /** What has come from the shop lately: the payment it was bought with, and the real time it came. */
  parcels?: { id: string; at: number }[]
  vehicles?: Vehicle[]
  asks?: Ask[]
  secrets?: Secret[]
  /** The surprises that have happened lately, newest last. */
  surprises?: string[]
  nextSurprise?: number
  weather?: WeatherState
  events: StoryEvent[]
  vacancies: { job: JobId; since: number }[]
  levy: number
  mayor: string | null
  budget: { day: string; neurons: number; calls: number; restUntil: number }
}

/** Story and payments waiting to be saved. */
export interface Outbox {
  events: StoryEvent[]
  ledger: LedgerRow[]
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export const hasMind = (p: Person) => p.kind !== 'npc'

export const awake = (p: Person) => p.alive && p.doing.what !== 'sleep'

export const bankOf = (id: string) => `bank:${id}`

export const cashOf = (id: string) => `cash:${id}`

export const purseOf = (handler: string) => `purse:${handler}`

export const savingsOf = (id: string) => `savings:${id}`

export const trustOf = (id: string) => `trust:${id}`

export function relate(p: Person, other: string): Bond {
  return (p.relationships[other] ??= { id: other, label: 'neighbour', closeness: 0, note: '' })
}

export function warm(p: Person, other: string, by: number) {
  const r = relate(p, other)

  r.closeness = Math.round(clamp(r.closeness + by, -100, 100))
  if (r.label === 'neighbour' && r.closeness >= 35) r.label = 'friend'
  if (r.label === 'friend' && r.closeness < 10) r.label = 'neighbour'
}

/** Puts someone's own words in quotes, even when they're quoting someone else. */
export const inTheirWords = (text: string) => `“${text.replaceAll('“', '‘').replaceAll('”', '’')}”`

/** What people do slowly makes them who they are. */
export function shape(p: Person, trait: keyof Traits, by: number) {
  p.traits[trait] = Math.round(clamp(p.traits[trait] + by, 0.05, 0.95) * 100) / 100
}

/** The state of a city, and the only way to change its money, memories and story. */
export class City {
  readonly state: World
  private outbox: Outbox = { events: [], ledger: [] }

  constructor(state: World) {
    this.state = state
  }

  /** Hands over everything waiting to be saved. */
  takeOutbox(): Outbox {
    const taken = this.outbox

    this.outbox = { events: [], ledger: [] }

    return taken
  }

  /** Puts back what couldn't be saved, ahead of anything newer. */
  returnOutbox(box: Outbox) {
    this.outbox = { events: [...box.events, ...this.outbox.events], ledger: [...box.ledger, ...this.outbox.ledger] }
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)]!
  }

  random() {
    this.state.seed = (this.state.seed + 0x6d2b79f5) | 0

    let t = Math.imul(this.state.seed ^ (this.state.seed >>> 15), 1 | this.state.seed)

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  ageOf(p: Person) {
    return Math.floor((this.state.time - p.born) / YEAR)
  }

  isAdult(p: Person) {
    return this.ageOf(p) >= 18
  }

  living() {
    return Object.values(this.state.people).filter((p) => p.alive)
  }

  nameOf(id: string) {
    return this.state.people[id]?.name ?? 'someone'
  }

  balance(account: string) {
    return this.state.accounts[account] ?? 0
  }

  moneyOf(id: string) {
    return this.balance(bankOf(id)) + this.balance(cashOf(id))
  }

  /** Moves handsels from one account to another. Returns false, and moves nothing, if there aren't enough. */
  transfer(from: string, to: string, amount: number, reason: string) {
    if (!Number.isInteger(amount) || amount <= 0 || from === to) return false
    if (this.balance(from) < amount) return false
    this.state.accounts[from] = this.balance(from) - amount
    this.state.accounts[to] = this.balance(to) + amount
    this.outbox.ledger.push({ id: this.state.nextId++, at: this.state.time, from, to, amount, reason })

    return true
  }

  /** Someone pays from their pocket first, then from the bank. */
  pay(person: string, to: string, amount: number, reason: string) {
    if (this.moneyOf(person) < amount) return false

    const pocket = Math.min(this.balance(cashOf(person)), amount)

    if (pocket) this.transfer(cashOf(person), to, pocket, reason)
    if (amount > pocket) this.transfer(bankOf(person), to, amount - pocket, reason)

    return true
  }

  totalSupply() {
    return Object.values(this.state.accounts).reduce((a, b) => a + b, 0)
  }

  remember(p: Person, text: string, weight: number, about: string[] = [], lesson?: string, tense = false) {
    p.memories.push({
      id: this.state.nextId++,
      at: this.state.time,
      text,
      weight,
      about,
      ...(lesson ? { lesson } : {}),
      ...(tense ? { tense } : {}),
    })
    if (weight >= 6 && about.length === 1) relate(p, about[0]!).because = text
    if (p.memories.length <= 120) return

    let worst = 0
    let low = Infinity

    p.memories.forEach((m, i) => {
      const score = this.memoryScore(m, [])

      if (score < low) [low, worst] = [score, i]
    })
    p.memories.splice(worst, 1)
  }

  memoryScore(m: Memory, about: string[]) {
    const days = (this.state.time - m.at) / 1440

    return m.weight + 4 * Math.exp(-days / 4) + (m.about.some((a) => about.includes(a)) ? 4 : 0)
  }

  tell(kind: EventKind, who: string[], title: string, text: string, weight: number, because?: string) {
    const event: StoryEvent = {
      id: this.state.nextId++,
      at: this.state.time,
      kind,
      who,
      title,
      text,
      weight,
      ...(because ? { because } : {}),
    }

    this.state.events.push(event)
    if (this.state.events.length > 400) this.state.events.splice(0, this.state.events.length - 400)
    this.outbox.events.push(event)

    return event
  }

  /** Tells a part of the story that isn't for everyone. */
  confide(what: Privacy, ...told: Parameters<City['tell']>) {
    const event = this.tell(...told)

    event.private = what

    return event
  }
}
