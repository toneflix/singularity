import {
  DAY,
  HOUR,
  YEAR,
  aPiece,
  awarenessStage,
  dayOf,
  garmentOf,
  hourOf,
  pieceName,
  thingName,
  type Piece,
  type PlaceId,
} from '@singularity/shared'

import { Aims } from '../people/aims.ts'
import { Dilemmas } from './dilemmas.ts'
import { Garage, type Ride } from '../property/garage.ts'
import { Housing, type Deal } from '../property/housing.ts'
import { Furnishing, type Errand } from '../property/furnishing.ts'
import { JOBS } from '../people/jobs.ts'
import { Romance } from '../people/romance.ts'
import { Secrets } from '../people/secrets.ts'

import { answersTo, skyTalk } from '../city/skytalk.ts'

import { PRICES, type Simulation } from '../game/sim.ts'

import { ownLines, rememberedLines } from '../people/voices.ts'
import type { Mood, Remark, View } from '../people/wardrobe.ts'

import {
  type ActivityId,
  type City,
  type DilemmaTrigger,
  awake,
  bankOf,
  cashOf,
  clamp,
  hasMind,
  inTheirWords,
  relate,
  warm,
  type Person,
  type Tone,
  type Trigger,
} from '../game/world.ts'

export type Act =
  | { do: 'talk'; to: string; tone: Tone; about?: Remark }
  | { do: 'reply'; to: string; tone: Tone; heard: Tone }
  | { do: 'visit'; to: string }
  | { do: 'go'; place: PlaceId; what: 'idle' | 'pray' | 'rest'; text: string }
  | { do: 'play'; activity: ActivityId }
  | { do: 'invite'; to: string; activity: ActivityId }
  | { do: 'come_along'; to: string; activity: ActivityId }
  | { do: 'stay_behind'; to: string }
  | { do: 'ask_loan'; to: string; amount: number }
  | { do: 'lend'; to: string; amount: number }
  | { do: 'refuse'; to: string; amount: number }
  | { do: 'repay'; debt: number }
  | { do: 'treat'; to: string }
  | { do: 'steal' }
  | { do: 'ask_out'; to: string }
  | { do: 'say_yes'; to: string }
  | { do: 'say_no'; to: string }
  | { do: 'kiss'; to: string; further: boolean }
  | { do: 'kiss_back'; to: string; further: boolean }
  | { do: 'pull_away'; to: string }
  | { do: 'campaign' }
  | { do: 'change'; mood: Mood }
  | { do: 'buy_clothes'; piece: Piece }
  | { do: 'give_clothes'; to: string; piece: Piece }
  | { do: 'take_in'; child: string }
  | { do: 'not_now'; child: string }
  | { do: 'confide'; to: string; secret: number }
  | { do: 'gossip'; to: string; secret: number }
  | { do: 'put_aside'; amount: number }
  | { do: 'dip_in'; amount: number }
  | { do: 'face'; dilemma: DilemmaTrigger; answer: string }
  | { do: 'report'; child: string }
  | { do: 'walk_on'; child: string }
  | { do: 'ask_help'; to: string }
  | { do: 'beg' }
  | { do: 'childrens_home' }
  | { do: 'housing'; deal: Deal }
  | { do: 'furnish'; errand: Errand }
  | { do: 'give_thing'; to: string; thing: number }
  | { do: 'ride'; ride: Ride }
  | { do: 'carry_on' }

export interface Option {
  act: Act
  label: string
  /** How likely ordinary code is to pick this, given who they are. */
  pull: number
}

export interface Choice {
  act: Act
  say: string
  thought: string
}

/** Game minutes between ordinary decisions. */
export const MOMENT_GAP = 12 * HOUR

/** The most choices anyone weighs up at once. */
const MOST_OPTIONS = 12
const FIGHT_GAP = 5 * DAY

const TALK: Record<Tone, string> = {
  kind: 'Say something kind to',
  honest: 'Be honest with',
  joke: 'Joke around with',
  argue: 'Have it out with',
  sorry: 'Say sorry to',
}

const REPLY: Record<Tone, string> = {
  kind: 'Answer kindly',
  honest: 'Answer honestly',
  joke: 'Laugh it off',
  argue: 'Snap back',
  sorry: 'Say sorry',
}

const EFFECT: Record<Tone, number> = { kind: 5, honest: 2, joke: 4, argue: -11, sorry: 6 }

const REMARK_TONE: Record<View, Tone> = { admire: 'kind', tease: 'joke', scorn: 'argue' }

/** What people say about each other's clothes, then the ways it might be answered. */
const CLOTHES_TALK: Record<View, { say: (name: string, many: boolean) => string[]; reply: string[] }> = {
  admire: {
    say: (x, many) => [
      `${many ? 'Those' : 'That'} ${x}. Where did you get ${many ? 'them' : 'it'}?`,
      `I like the ${x}. Really like ${many ? 'them' : 'it'}.`,
      `The ${x} ${many ? 'suit' : 'suits'} you.`,
      `I saw the ${x} before I saw you. That’s a compliment.`,
    ],
    reply: [
      'You noticed! I nearly didn’t wear it.',
      'Market. Don’t tell anyone what I paid.',
      'Keep talking like that and I’ll never take it off.',
    ],
  },
  tease: {
    say: (x, many) => [
      `Did the ${x} lose a bet, or did you?`,
      `I could see ${many ? 'those' : 'that'} ${x} from the pier.`,
      `${many ? 'Those' : 'That'} ${x}. Brave.`,
    ],
    reply: ['You’re only jealous.', 'Says you, dressed in the dark.', 'I like it, and I’m not taking questions.'],
  },
  scorn: {
    say: (x, many) => [
      `You came out in ${many ? 'those' : 'that'} ${x}? On purpose?`,
      `Somebody should have told you about the ${x}.`,
      `I can’t take you seriously in the ${x}.`,
    ],
    reply: ['Nobody asked you.', 'I didn’t dress for you.', 'That was unkind, and you know it.'],
  },
}

const wornWords = ({ piece }: Remark) => [pieceName(piece), garmentOf(piece).many ?? false] as const

const close = (p: Person, id: string) => p.relationships[id]?.closeness ?? 0

export const FAMILY = [
  'son',
  'daughter',
  'mum',
  'dad',
  'aunt',
  'uncle',
  'niece',
  'nephew',
  'brother',
  'sister',
  'guardian',
  'ward',
  'like a dad',
  'parent',
  'child',
  'aunt or uncle',
  'niece or nephew',
  'grandmother',
  'grandfather',
  'grandparent',
  'granddaughter',
  'grandson',
  'grandchild',
  'sibling',
]

/** Whether two people could fall for each other. Always the same for the same pair. */
export function spark(a: Person, b: Person) {
  let h = 7

  for (const c of [a.id, b.id].sort().join('&')) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0

  return h % 100 < 30 || [a.relationships[b.id], b.relationships[a.id]].some((r) => r?.note.includes('rehearse'))
}

const LINES: Record<Tone, string[]> = {
  kind: [
    'You look like you could use a good day.',
    'I’m glad you’re here.',
    'If you need anything, you know where I am.',
    'Have you eaten? Properly, I mean.',
  ],
  honest: [
    'Can I say something you might not like?',
    'I’m not going to pretend everything’s fine.',
    'I’d rather tell you now than let it sit.',
  ],
  joke: [
    'Careful, somebody might think you’re enjoying yourself.',
    'If the tram was any slower it’d be a bench.',
    'I had a plan for today. It’s gone now.',
  ],
  argue: ['Don’t talk to me like that.', 'You always do this.', 'I’ve heard enough from you today.'],
  sorry: ['I was out of order. I’m sorry.', 'I shouldn’t have said that.', 'Can we start again?'],
}

/** Small talk for people without AI: something to say, then the ways it might be answered. */
const CHAT: Record<'kind' | 'joke', string[][]> = {
  kind: [
    [
      'Have you eaten? Properly, I mean.',
      'Toast counts. Don’t look at me like that.',
      'I will. After this. I promise.',
    ],
    ['You look tired.', 'I am. Thanks for noticing, though.', 'It’s just my face. But thank you.'],
    ['How’s your week been?', 'Long. Better now.', 'Same as last week, with more rain.'],
    ['I saved you the good seat.', 'You’re a hero. Move over.', 'There’s a good seat?'],
    [
      'You did well yesterday. I wanted to say so.',
      'You saw that? Thanks. Really.',
      'I nearly didn’t bother. Glad I did.',
    ],
    ['Do you need a hand with anything?', 'Not today. Ask me again on rent day.', 'Honestly? Just company.'],
    ['It’s good to see you.', 'You too. It’s been too quiet.', 'You saw me yesterday. But go on.'],
    ['Is that coat warm enough?', 'It’s warm enough if I keep moving.', 'No. It looks good, though, doesn’t it?'],
  ],
  joke: [
    [
      'If the tram gets any slower, it’ll be a bench.',
      'I’ve had good naps on that tram.',
      'Don’t let Otis hear you say that.',
    ],
    ['I had a plan for today. It’s gone now.', 'Mine left before breakfast.', 'You had a plan? Who are you?'],
    ['That gull stole my lunch again.', 'He’s got a family to feed.', 'You’re basically paying his rent.'],
    [
      'They say Orefall’s opening soon.',
      'They’ve said that since I had hair.',
      'I’ll believe it when I’m on the train.',
    ],
    [
      'I counted my money twice. It was sad both times.',
      'Try a third time. It builds character.',
      'Mine fits in one hand.',
    ],
    ['Smile, somebody might think you like it here.', 'I’d hate to start a rumour.', 'This is me smiling.'],
    ['I’m thinking of running for mayor.', 'You’d have to get up before noon.', 'I’d vote for you. Once.'],
    ['Is that a Sauri outside?', 'It is. Don’t ask what it cost.', 'I saw one in the showroom and walked straight back out.'],
    ['My Ganivo’s on the blink again.', 'Did you try hitting it?', 'You’ll have to talk to each other tonight.'],
    ['Smells like rain or fish. Hard to tell.', 'Round here it’s always both.', 'That’s Tomas’s jacket.'],
  ],
}

const REPLIES: Record<Tone, string[]> = {
  kind: [
    'That means a lot. Thank you.',
    'I’m listening. Go on.',
    'We’ll sort it out.',
    'You’re all right, you know that?',
  ],
  honest: [
    'I needed to hear that, I think.',
    'I don’t agree, but I’m glad you said it.',
    'I’ll be straight with you too: I’m tired.',
    'You’re not wrong.',
  ],
  joke: ['Put that on a sign.', 'You should be on the radio.', 'Is this going to cost me anything?'],
  argue: [
    'Mind your own business.',
    'And you’re perfect, are you?',
    'Not now. I mean it.',
    'Say that again and we’re done.',
  ],
  sorry: ['I know. I’m sorry.', 'You’re right, I was out of order.', 'That was my fault. Let’s start again.'],
}

const STAGE_TEXT = {
  unaware: '',
  uneasy: 'Something isn’t right. Things happen to me that feel arranged.',
  convinced: 'Someone is watching over me. I’m sure of it now.',
  settled: 'I know someone’s there. I’ve made my peace with it.',
} as const

/** The choices people can make, and what happens when they make them. */
export class Decisions {
  private readonly city: City
  private readonly simulation: Simulation
  readonly secrets: Secrets
  readonly aims: Aims
  readonly housing: Housing
  readonly furnishing: Furnishing
  readonly garage: Garage
  readonly dilemmas: Dilemmas
  readonly romance: Romance

  constructor(city: City, simulation: Simulation) {
    this.city = city
    this.simulation = simulation
    this.secrets = new Secrets(city, simulation)
    this.aims = new Aims(city)
    this.housing = new Housing(city, simulation.homes, this.aims)
    this.furnishing = new Furnishing(city, simulation)
    this.garage = new Garage({ city, simulation, aims: this.aims })
    this.dilemmas = new Dilemmas({ city, simulation, secrets: this.secrets })
    this.romance = new Romance({ city, simulation })
  }

  private get w() {
    return this.city.state
  }

  private nearby(p: Person) {
    return this.city.living().filter((o) => o !== p && o.place === p.place && awake(o) && this.city.ageOf(o) >= 3)
  }

  /** People don't have the same fight every day. */
  private foughtLately(p: Person, other: string) {
    return p.memories.some((m) => m.tense && m.about.includes(other) && this.w.time - m.at < FIGHT_GAP)
  }

  private owes(from: string, to: string) {
    return this.w.debts.filter((d) => d.from === from && d.to === to).reduce((a, d) => a + d.amount, 0)
  }

  /** Whether two people can be together: adults, unrelated, single, and neither knew the other as a child. */
  mayDate(a: Person, b: Person) {
    if (!this.city.isAdult(a) || !this.city.isAdult(b)) return false
    if (FAMILY.includes(a.relationships[b.id]?.label ?? '') || FAMILY.includes(b.relationships[a.id]?.label ?? ''))
      return false

    const [younger, older] = a.born > b.born ? [a, b] : [b, a]
    const gap = (younger.born - older.born) / YEAR
    const youngerWhenTheyMet = (Math.max(a.arrived, b.arrived) - younger.born) / YEAR

    if (youngerWhenTheyMet < 18 && gap > 3) return false
    if (this.city.ageOf(younger) < this.city.ageOf(older) / 2 + 7) return false

    return !this.partnerOf(a) && !this.partnerOf(b)
  }

  partnerOf(p: Person) {
    return Object.values(p.relationships).find((r) => r.label === 'partner' && this.w.people[r.id]?.alive)?.id ?? null
  }

  running() {
    return this.simulation.running()
  }

  /** Grown-ups only take children to the beach if they're family or look after them. */
  private mayGoTogether(a: Person, b: Person) {
    if (this.city.isAdult(a) === this.city.isAdult(b)) return true

    return a.guardian === b.id || b.guardian === a.id || FAMILY.includes(a.relationships[b.id]?.label ?? '')
  }

  /** Where an outing goes, following "come". */
  trip(activity: ActivityId) {
    return this.simulation.beach.trip(activity)
  }

  /** Going to the beach or out on a boat alone, or asking someone along. */
  private beachOptions(p: Person, people: Person[], add: (act: Act, label: string, pull: number) => void) {
    const { beach, spirits } = this.simulation
    const low = spirits.isLow(p)
    const tired = p.played && this.w.time - p.played.at < 6 * HOUR ? 1.5 : 0
    const dull = (1 - Math.min(1, this.simulation.weather.appeal())) * 2

    for (const { id, pull } of beach.ideas(p).slice(0, 2)) {
      const plan = `${beach.place(id) === 'beach' && p.place !== 'beach' ? 'go to the beach and ' : ''}${beach.plan(id)}`

      add({ do: 'play', activity: id }, `${plan[0]!.toUpperCase()}${plan.slice(1)}`, pull - tired - dull + (low ? 0.8 : 0))
    }

    const friend = people
      .filter((o) => close(p, o.id) >= 15 && !['work', 'school', 'heal'].includes(o.doing.what))
      .filter((o) => this.mayGoTogether(p, o))
      .sort((a, b) => Number(spirits.isLow(b)) - Number(spirits.isLow(a)) || close(p, b.id) - close(p, a.id))[0]

    const idea = friend && beach.ideas(p, friend)[0]

    if (!friend || !idea) return
    add(
      { do: 'invite', to: friend.id, activity: idea.id },
      `Ask ${friend.name} to come ${beach.trip(idea.id)} ${beach.asking(idea.id)}`,
      p.traits.social + idea.pull * 0.5 - tired - dull + (low ? 0.5 : 0) + (spirits.isLow(friend) ? p.traits.kind * 1.5 : 0),
    )
  }

  /** What someone's secrets and savings let them do in a free moment. */
  private privateOptions(p: Person, people: Person[], add: (act: Act, label: string, pull: number) => void) {
    const t = p.traits
    const mine = this.secrets.ownedBy(p).find((s) => !s.out)

    if (mine) {
      const strangers = people.filter((o) => !mine.knownBy.includes(o.id))
      const hurt = strangers.find((o) => mine.hurts.includes(o.id))
      const friend = strangers.find((o) => !mine.hurts.includes(o.id) && close(p, o.id) >= 45)

      if (hurt)
        add(
          { do: 'confide', to: hurt.id, secret: mine.id },
          `Tell ${hurt.name} the truth: ${mine.mine}`,
          t.honest * 1.6 + (60 - p.needs.calm) / 60 - 1.4,
        )
      if (friend)
        add(
          { do: 'confide', to: friend.id, secret: mine.id },
          `Tell ${friend.name} your secret: ${mine.mine}`,
          t.honest + (60 - p.needs.calm) / 50 - 0.8,
        )
    }

    for (const s of this.secrets.knownTo(p).filter((x) => !x.out)) {
      const ear = people.find((o) => o.id !== s.owner && !s.knownBy.includes(o.id))

      if (!ear) continue
      add(
        { do: 'gossip', to: ear.id, secret: s.id },
        `Tell ${ear.name} what you know about ${this.city.nameOf(s.owner)}`,
        t.social + 0.3 - t.kind * 1.1 - close(p, s.owner) / 45 + (s.hurts.includes(ear.id) ? t.honest : 0),
      )
      break
    }

    const spare = this.aims.spare(p)

    if (spare >= 20 || (spare > 0 && this.aims.saved(p) + spare >= p.aim!.target))
      add({ do: 'put_aside', amount: spare }, `Put ${spare} aside for “${p.aim!.text}”`, 0.8 + t.ambition * 1.5)

    const need = Math.min(this.aims.saved(p), Math.max(p.overdueRent, p.needs.food < 30 ? 60 : 0))

    if (need > 0 && this.city.moneyOf(p.id) < Math.max(60, p.overdueRent))
      add({ do: 'dip_in', amount: need }, `Take ${need} out of what you’ve saved for “${p.aim?.text ?? 'one day'}”`, 3)
  }

  optionsFor(p: Person, why: Trigger): Option[] {
    const t = p.traits
    const out: Option[] = []
    const add = (act: Act, label: string, pull: number) => out.push({ act, label, pull: Math.max(0.01, pull) })

    if (why.type === 'dilemma') {
      for (const a of this.dilemmas.answers(p, why)) add({ do: 'face', dilemma: why, answer: a.key }, a.label, a.pull)

      if (!out.length) add({ do: 'carry_on' }, 'Carry on with what you’re doing', 1)

      return out
    }

    if (why.type === 'orphan') {
      const child = this.city.nameOf(why.child)

      add(
        { do: 'take_in', child: why.child },
        `Take ${child} in and look after them`,
        t.kind * 3 + close(p, why.child) / 40 + (this.city.moneyOf(p.id) > 150 ? 0.5 : -0.8),
      )
      add({ do: 'not_now', child: why.child }, `Say you can’t look after ${child}`, 1.4 - t.kind)

      return out
    }

    if (why.type === 'foundling') {
      const child = this.w.people[why.child]

      if (!child?.alive || !child.alone) return [{ act: { do: 'carry_on' }, label: 'Carry on', pull: 1 }]

      const who = this.city.ageOf(child) < 3 ? 'the baby' : child.name
      const wards = this.city.living().filter((o) => o.guardian === p.id).length

      add(
        { do: 'take_in', child: child.id },
        `Take ${who} home and look after them from now on`,
        t.kind * 2.6 + Math.min(0.8, this.city.moneyOf(p.id) / 800) + close(p, child.id) / 40 - wards * 1.2 - 1.3,
      )
      add(
        { do: 'report', child: child.id },
        `Take ${who} to the city children’s home`,
        0.2 + t.honest * 0.6 + t.kind * 0.4,
      )
      add(
        { do: 'walk_on', child: child.id },
        'Keep walking and say nothing',
        2.4 - t.kind * 1.7 - (why.asked ? 0.4 : 0),
      )

      return out
    }

    if (why.type === 'asked_for_loan') {
      const { by, amount } = why
      const spare = this.city.moneyOf(p.id)

      if (spare >= amount)
        add(
          { do: 'lend', to: by, amount },
          `Lend ${this.city.nameOf(by)} ${amount} handsels`,
          t.kind * 2 +
            close(p, by) / 35 +
            (this.simulation.standing.score(this.w.people[by]!) - 50) / 40 +
            (spare > amount * 4 ? 0.8 : -0.6) -
            this.owes(by, p.id) / 80,
        )
      add(
        { do: 'refuse', to: by, amount },
        `Tell ${this.city.nameOf(by)} no`,
        1.3 - t.kind * 0.6 + this.owes(by, p.id) / 80,
      )

      return out
    }

    if (why.type === 'invited') {
      const by = this.w.people[why.by]

      if (by?.alive && this.simulation.beach.ideas(by, p).some((i) => i.id === why.activity))
        add(
          { do: 'come_along', to: why.by, activity: why.activity },
          `Go ${this.trip(why.activity)} with ${by.name}`,
          0.8 + t.social + close(p, why.by) / 40,
        )
      add(
        { do: 'stay_behind', to: why.by },
        `Tell ${this.city.nameOf(why.by)} you’d rather not today`,
        this.simulation.spirits.isLow(p) ? 1 : 0.4,
      )

      return out
    }

    if (why.type === 'asked_out') {
      const by = this.w.people[why.by]

      if (by && this.mayDate(p, by))
        add({ do: 'say_yes', to: why.by }, `Say yes to ${by.name}`, close(p, why.by) / 22 - 1)
      add({ do: 'say_no', to: why.by }, `Turn ${this.city.nameOf(why.by)} down gently`, 1.2)

      return out
    }

    if (why.type === 'kissed') {
      this.romance.answers(p, why, add)

      return out
    }

    if (why.type === 'spoken_to') {
      const liked = close(p, why.by)
      const hurt = why.tone === 'argue'

      for (const tone of ['kind', 'honest', 'joke', 'argue', 'sorry'] as const) {
        const pull = {
          kind: t.kind * 2 + liked / 50 - (hurt ? 1 : 0),
          honest: t.honest * 1.6,
          joke: t.social + (hurt ? -0.8 : 0.3),
          argue: (hurt ? 1.6 : liked < 0 ? -0.5 : -5) + t.bold * 0.5 - t.kind * 0.7 - liked / 80,
          sorry: hurt ? t.kind * 1.3 + liked / 80 : -2,
        }[tone]

        add({ do: 'reply', to: why.by, tone, heard: why.tone }, REPLY[tone], pull)
      }

      return out
    }

    const people = this.nearby(p)
    const hour = hourOf(this.w.time)
    const busy = p.doing.what === 'work' || p.doing.what === 'school' || p.doing.what === 'heal'
    const adult = this.city.isAdult(p)
    const hungry = p.needs.food < 25 && this.city.moneyOf(p.id) < PRICES.bakery

    if (p.alone && !busy) {
      const grownUp = people
        .filter((o) => this.city.isAdult(o) && !p.alone!.asked.includes(o.id))
        .sort((a, b) => close(p, b.id) - close(p, a.id))[0]

      if (grownUp) add({ do: 'ask_help', to: grownUp.id }, `Tell ${grownUp.name} you’ve got nowhere to go`, 1.2)
      if (hungry) add({ do: 'beg' }, 'Sit in the market and ask people for money', 1.6 - t.bold * 0.5)
      add(
        { do: 'childrens_home' },
        'Go to the city children’s home and ask for a bed',
        (this.city.ageOf(p) < 13 ? 0.6 : -0.8) - t.bold * 0.8 + (100 - p.health) / 60,
      )
    }

    this.privateOptions(p, people, add)
    this.romance.options(p, add)

    const wanted = p.aim?.doneAt === null ? p.aim.to : undefined
    const matters = (o: Person) => (o.id === wanted ? 200 : Math.abs(close(p, o.id)))
    const known = [...people].sort((a, b) => matters(b) - matters(a)).slice(0, 2)

    for (const o of known) {
      const c = close(p, o.id)
      const tone: Tone =
        c < -5
          ? t.bold > 0.6 && !this.foughtLately(p, o.id)
            ? 'argue'
            : 'honest'
          : this.owes(o.id, p.id)
            ? 'honest'
            : t.social > 0.6
              ? 'joke'
              : 'kind'

      add(
        { do: 'talk', to: o.id, tone },
        `${TALK[tone]} ${o.name}`,
        (o.id === wanted ? 1.6 : 1.2) + t.social + (100 - p.needs.company) / 60,
      )
      if (c < 0) add({ do: 'talk', to: o.id, tone: 'sorry' }, `${TALK.sorry} ${o.name}`, t.kind - 0.2)
      else if (tone !== 'kind') add({ do: 'talk', to: o.id, tone: 'kind' }, `${TALK.kind} ${o.name}`, t.kind)

      const help = this.simulation.wardrobe.spareFor(p, o)

      if (help && !p.memories.some((m) => m.gave && m.about.includes(o.id) && this.w.time - m.at < 3 * DAY))
        add(
          { do: 'give_clothes', to: o.id, piece: help },
          `Give ${o.name} your ${pieceName(help)}, because they’re ${this.simulation.weather.exposure(o) === 'soaked' ? 'soaked' : 'freezing'}`,
          t.kind * 2.6 + c / 50 - 1.2 + (this.city.isAdult(o) ? 0 : 0.6),
        )

      const present = !p.alone && c >= 30 ? this.furnishing.present(p, o) : null

      if (present)
        add(
          { do: 'give_thing', to: o.id, thing: present.id },
          `Give ${o.name} your ${thingName(present)}`,
          t.kind * 1.8 + c / 60 - 1.9 + (this.city.isAdult(o) ? 0 : 0.5),
        )

      const about = this.simulation.wardrobe.remark(p, o)

      if (about) {
        const [worn, many] = wornWords(about)

        add(
          { do: 'talk', to: o.id, tone: REMARK_TONE[about.view], about },
          {
            admire: `Tell ${o.name} you like the ${worn}`,
            tease: `Tease ${o.name} about the ${worn}`,
            scorn: `Tell ${o.name} what you really think of ${many ? 'those' : 'that'} ${worn}`,
          }[about.view],
          1.1 + this.simulation.wardrobe.eye(p) + (about.view === 'admire' ? t.kind * 0.5 : 0),
        )
      }

      if (adult && c >= 62 && !busy && spark(p, o) && this.mayDate(p, o))
        add({ do: 'ask_out', to: o.id }, `Tell ${o.name} how you feel`, (c - 70) / 20 + t.bold)
    }

    const mine = this.w.debts.filter((d) => d.from === p.id)

    for (const d of mine)
      if (this.city.balance(bankOf(p.id)) + 0 >= d.amount && this.w.people[d.to]?.alive)
        add(
          { do: 'repay', debt: d.id },
          `Pay ${this.city.nameOf(d.to)} back the ${d.amount} you owe`,
          t.honest * 2.2 + (this.city.moneyOf(p.id) > d.amount * 2 ? 1 : -1),
        )

    if (adult && (hungry || p.overdueRent > 0)) {
      const lender = this.city
        .living()
        .filter((o) => o !== p && this.city.isAdult(o) && close(p, o.id) > 25)
        .sort((a, b) => close(p, b.id) - close(p, a.id))[0]

      const amount = p.overdueRent > 0 ? Math.min(200, p.overdueRent) : 40

      if (lender && this.owes(p.id, lender.id) < 200)
        add(
          { do: 'ask_loan', to: lender.id, amount },
          `Ask ${lender.name} to lend you ${amount} handsels`,
          1.4 + (hungry ? 1 : 0) - t.honest * 0.3,
        )
    }

    if (hungry) {
      add(
        { do: 'steal' },
        'Take some food from the market and hope nobody sees',
        1.2 - t.honest * 1.3 + (100 - p.needs.food) / 90,
      )

      const kindest = people.filter((o) => close(p, o.id) > 10)[0]

      if (kindest)
        add({ do: 'talk', to: kindest.id, tone: 'honest' }, `Admit to ${kindest.name} that you haven’t eaten`, 1.5)
    }

    if (!busy && hour >= 7 && hour < 22) {
      const hungryFriend = people.find((o) => o.needs.food < 35 && this.city.moneyOf(o.id) < 20)

      if (hungryFriend && this.city.moneyOf(p.id) > 60)
        add({ do: 'treat', to: hungryFriend.id }, `Buy ${hungryFriend.name} a proper meal`, t.kind * 3)

      const missed = this.city
        .living()
        .filter((o) => o !== p && awake(o) && o.place !== p.place && o.place !== 'sea' && (close(p, o.id) > 25 || o.id === wanted))
        .sort((a, b) => matters(b) - matters(a))
        .slice(0, 2)

      for (const o of missed)
        add(
          { do: 'visit', to: o.id },
          `Go and find ${o.name}`,
          0.8 + (o.id === wanted ? 0.5 : 0) + (100 - p.needs.company) / 50,
        )

      this.beachOptions(p, people, add)
      add(
        { do: 'go', place: 'pier', what: 'idle', text: 'Thinking things over on the pier' },
        'Walk to the pier and think',
        (0.5 + (100 - p.needs.calm) / 45) * Math.min(1, this.simulation.weather.appeal()),
      )
      if (adult || awarenessStage(p.awareness) !== 'unaware')
        add(
          { do: 'go', place: 'chapel', what: 'pray', text: 'Talking to the Watcher' },
          'Go to the chapel and talk to the Watcher',
          t.faith + p.awareness / 60,
        )
      if (p.needs.rest < 45)
        add(
          { do: 'go', place: p.home, what: 'rest', text: 'Putting their feet up at home' },
          'Go home and rest',
          (60 - p.needs.rest) / 20,
        )
      if (adult && t.ambition > 0.6 && this.w.mayor !== p.id)
        add({ do: 'campaign' }, 'Talk to people in the market about running for mayor', t.ambition * 1.2)
    }

    if (!busy && !p.alone && p.place === p.home) {
      const seeing = this.partnerOf(p)
      const tired = p.needs.rest < 40

      add(
        { do: 'change', mood: tired ? 'comfy' : 'best' },
        tired
          ? 'Change into something comfortable'
          : `Put on something you feel good in${seeing ? ` for ${this.city.nameOf(seeing)}` : ''}`,
        0.1 + this.simulation.wardrobe.eye(p) + (seeing ? 0.4 : 0),
      )
    }

    if (adult && !busy && !hungry && !p.overdueRent && hour >= 9 && hour < 18)
      for (const piece of this.simulation.wardrobe.offers(p))
        add(
          { do: 'buy_clothes', piece },
          `Buy ${aPiece(piece)}${garmentOf(piece).brand ? ` by ${garmentOf(piece).brand}` : ''} at the market for ${garmentOf(piece).price} handsels`,
          this.simulation.wardrobe.eye(p) +
            this.simulation.wardrobe.longing(p, piece) * 0.4 -
            0.3 +
            (this.simulation.wardrobe.helps(p, piece) ? 1.4 : 0),
        )

    if (adult && !busy && !hungry && hour >= 9 && hour < 18)
      this.housing.options(p, (deal, label, pull) => add({ do: 'housing', deal }, label, pull))

    if (!busy && !p.alone) {
      const errand = (e: Errand, label: string, pull: number) => add({ do: 'furnish', errand: e }, label, pull)

      this.furnishing.options(p, errand)
      if (adult && !hungry && !p.overdueRent && hour >= 9 && hour < 18) this.furnishing.shopping(p, errand)
    }

    if (!p.alone && !busy && !hungry && hour >= 9 && hour < 18)
      this.garage.options(p, (ride, label, pull) => add({ do: 'ride', ride }, label, pull))

    add({ do: 'carry_on' }, 'Carry on with what you’re doing', busy ? 1.2 : 0.4)

    if (out.length <= MOST_OPTIONS) return out

    // The last one is always carrying on as they were.
    return [
      ...out
        .slice(0, -1)
        .sort((a, b) => b.pull - a.pull)
        .slice(0, MOST_OPTIONS - 1),
      out.at(-1)!,
    ]
  }

  /** Picks an option from someone's traits and a little luck, without AI. */
  chooseByNature(p: Person, why: Trigger, options: Option[]): Choice {
    const weights = options.map((o) => Math.exp(o.pull))
    let roll = this.city.random() * weights.reduce((a, b) => a + b, 0)
    const i = weights.findIndex((x) => (roll -= x) <= 0)
    const act = options[i < 0 ? options.length - 1 : i]!.act

    return { act, say: this.line(p, act, why), thought: this.idleThought(p, why) }
  }

  private say(list: string[]) {
    return list[Math.floor(this.city.random() * list.length)]!
  }

  private line(p: Person, act: Act, why: Trigger): string {
    switch (act.do) {
      case 'face':
        return this.dilemmas.line(p, act.dilemma, act.answer)
      case 'confide': {
        const s = this.secrets.find(act.secret)

        return s
          ? `${this.say(['I’ve never told anyone this.', 'Can I tell you something? You can’t laugh.', 'I can’t keep carrying this.'])} ${s.mine}`
          : ''
      }
      case 'gossip':
        return this.say([
          `You didn’t hear this from me, but it’s about ${this.city.nameOf(this.secrets.find(act.secret)?.owner ?? '')}.`,
          'I probably shouldn’t say. All right, I’m going to say.',
          'Promise you won’t tell anyone. That’s what I promised, too.',
        ])
      case 'talk':
        if (act.about) return this.say(CLOTHES_TALK[act.about.view].say(...wornWords(act.about)))

        if (act.tone === 'kind' || act.tone === 'joke') {
          const { weather } = this.simulation
          const state = this.w.people[act.to] ? weather.exposure(this.w.people[act.to]!) : null

          if (this.city.random() < (state ? 0.6 : 0.2)) return this.say(skyTalk(weather.now, state))
        }

        if (this.city.random() < 0.7) {
          const own = [...rememberedLines(p, act.to, act.tone), ...ownLines(p, act.tone)]

          if (own.length) return this.say(own)
        }

        if ((act.tone === 'kind' || act.tone === 'joke') && this.city.random() < 0.85)
          return CHAT[act.tone][Math.floor(this.city.random() * CHAT[act.tone].length)]![0]!
        if (act.tone === 'honest' && this.owes(act.to, p.id))
          return `About that ${this.owes(act.to, p.id)}. I do need it back.`

        return this.say(LINES[act.tone])
      case 'reply': {
        if (why.type === 'spoken_to' && why.about && act.tone !== 'sorry' && act.tone !== 'honest')
          return this.say(CLOTHES_TALK[why.about.view].reply)

        const chat =
          why.type === 'spoken_to'
            ? ([...CHAT.kind, ...CHAT.joke].find(([opening]) => opening === why.text)?.slice(1) ?? answersTo(why.text))
            : undefined

        if (chat && act.tone !== 'argue') return this.say(chat)

        const own = ownLines(p, act.tone)

        if (own.length && this.city.random() < 0.6) return this.say(own)

        return this.say(REPLIES[act.tone])
      }
      case 'invite':
        if (act.activity === 'sail')
          return this.say([
            'Come out on the boat. No phones, no rent, just water.',
            'I’ve got room for one more, and you look like you need it.',
            'Can you swim? You won’t need to. I’m only asking.',
          ])

        return this.say([
          `Come to the beach with me. We could go ${this.simulation.beach.asking(act.activity).replace(/^and /, 'and just ')}.`,
          'Leave all that. The sea’s right there.',
          'You, me, the beach. I’m not taking no for an answer. All right, I might.',
        ])
      case 'come_along':
        return this.say(['Go on, then.', 'I’ll get my towel.', 'I thought you’d never ask.', 'Yes. I need this.'])
      case 'stay_behind':
        return this.say([
          'Not today. Ask me again, though.',
          'I can’t face it today.',
          'You go. Tell me about it after.',
        ])
      case 'ask_loan':
        return `I hate asking. Could you lend me ${act.amount}? I’ll pay you back.`
      case 'lend':
        return 'All right. But I do want it back.'
      case 'refuse':
        return 'I can’t. Not this time.'
      case 'repay':
        return 'Here. All of it. Thank you for waiting.'
      case 'treat':
        return 'Come on, lunch is on me. No arguing.'
      case 'ask_out':
        return this.say([
          'I’ve been trying to say this for weeks. I like you.',
          'I keep finding reasons to walk past your door.',
          'I don’t want to be just your friend. There. I said it.',
          'Dinner. You and me. Not as friends, if you want that too.',
        ])
      case 'say_yes':
        return this.say([
          'I was wondering when you’d ask.',
          'Yes. Obviously yes.',
          'You took your time.',
          'I thought it was only me.',
        ])
      case 'say_no':
        return 'You’re a good friend, and I want to keep it that way.'
      case 'kiss':
      case 'kiss_back':
      case 'pull_away':
        return this.say(this.romance.lines(act.do))
      case 'campaign':
        return 'Cheaper stalls, fuller plates. That’s all I’m asking you to vote for.'
      case 'buy_clothes':
        return this.say(['I’ll take it. Don’t wrap it, I’m wearing it.', 'I’ve earned this.', 'It was looking at me.'])
      case 'give_clothes':
        return this.say(['Here. Don’t argue, just put it on.', 'You need this more than I do.', 'Take it. I’ve got another.'])
      case 'furnish':
        return this.say(this.furnishing.lines(act.errand))
      case 'give_thing':
        return this.say(['I want you to have this.', 'It looks better at yours. Trust me.', 'Take it. I keep thinking of you when I look at it.'])
      case 'housing':
        return this.say(this.housing.lines(act.deal))
      case 'ride':
        return this.say(this.garage.lines(act.ride))
      case 'take_in':
        return 'You’re coming home with me. That’s settled.'
      case 'not_now':
        return 'I wish I could. I just can’t.'
      case 'report':
        return 'Come on. Let’s get you somewhere warm.'
      case 'ask_help':
        return this.say([
          'I haven’t got anywhere to go.',
          'Could you help me? I’m on my own.',
          'Is there anywhere I can sleep?',
        ])
      case 'beg':
        return 'Spare anything? Even a little?'
      default:
        return ''
    }
  }

  private idleThought(p: Person, why: Trigger): string {
    if (why.type === 'whisper') return 'Something’s nagging at me, and I can’t say why.'
    if (p.needs.food < 25) return 'I can’t think straight when I’m this hungry.'
    if (p.overdueRent) return 'How am I going to cover the rent?'
    if (p.needs.rest < 25) return 'I could sleep standing up.'
    if (p.needs.company < 25) return 'I haven’t had a real conversation in days.'
    const exposure = this.simulation.weather.exposure(p)

    if (exposure)
      return {
        cold: 'I can’t feel my fingers.',
        soaked: 'I’m wet right down to my socks.',
        hot: 'It’s too hot to think.',
      }[exposure]
    if (p.needs.calm < 25) return 'Everything feels like too much today.'

    const goal = p.personality?.sections.goals

    return goal?.length ? goal[Math.floor(this.city.random() * goal.length)]!.text : 'Not a bad day, all told.'
  }

  /** Checks the choice is still possible, then makes it happen. Returns false if the moment has passed. */
  perform(p: Person, choice: Choice): boolean {
    const { act } = choice

    if (!p.alive) return false

    const other = 'to' in act ? this.w.people[act.to] : 'child' in act ? this.w.people[act.child] : undefined

    if (('to' in act || 'child' in act) && !other?.alive) return false

    const words = choice.say
    const quote = words ? ` “${words}”` : ''

    if (choice.thought) p.thought = choice.thought
    if (words && act.do !== 'carry_on') p.bubble = { text: words, at: this.w.time }

    switch (act.do) {
      case 'face':
        return this.dilemmas.settle(p, act.dilemma, act.answer, words)
      case 'confide':
      case 'gossip': {
        const s = this.secrets.find(act.secret)

        if (!s || other!.place !== p.place || !awake(other!)) return false

        return this.secrets[act.do](p, other!, s, words)
      }
      case 'furnish':
        return this.furnishing.settle(p, act.errand, words)
      case 'give_thing':
        return this.furnishing.give(p, other!, act.thing, words)
      case 'housing':
        return this.housing.settle(p, act.deal, words)
      case 'ride':
        return this.garage.settle(p, act.ride, words)
      case 'put_aside':
        return this.aims.putAside(p, act.amount)
      case 'dip_in':
        return this.aims.dipIn(p, act.amount)
      case 'talk': {
        if (other!.place !== p.place || !awake(other!)) return false
        if (act.about) return this.speakOfClothes(p, other!, act.about, words)

        warm(
          p,
          other!.id,
          EFFECT[act.tone] / 2 +
            this.simulation.wardrobe.impression(p, other!) +
            this.simulation.standing.impression(p, other!),
        )
        p.needs.company = clamp(p.needs.company + 14, 0, 100)
        this.city.remember(
          p,
          `I told ${other!.name}:${quote || ' what was on my mind.'}`,
          act.tone === 'argue' || act.tone === 'sorry' ? 5 : 3,
          [other!.id],
        )
        if (act.tone === 'argue')
          for (const [a, b] of [
            [p, other!],
            [other!, p],
          ] as const)
            this.city.remember(a, `${b.name} and I had words.`, 4, [b.id], undefined, true)

        const reason = p.relationships[other!.id]?.because
        const title = {
          kind: `${p.name} checks on ${other!.name}`,
          honest: `${p.name} is honest with ${other!.name}`,
          joke: `${p.name} makes ${other!.name} laugh`,
          argue: `${p.name} and ${other!.name} fall out`,
          sorry: `${p.name} says sorry to ${other!.name}`,
        }[act.tone]

        this.city.tell(
          'talk',
          [p.id, other!.id],
          title,
          words ? `“${words}”` : 'They talked for a while.',
          act.tone === 'argue' || act.tone === 'sorry' ? 3 : 1,
          act.tone === 'argue' && reason ? inTheirWords(reason) : undefined,
        )
        this.simulation.give(other!, { type: 'spoken_to', by: p.id, text: words, tone: act.tone })

        return true
      }
      case 'reply': {
        const change = Math.round((EFFECT[act.heard] + EFFECT[act.tone]) / 2)

        warm(p, act.to, change)
        warm(other!, p.id, change)
        p.needs.company = clamp(p.needs.company + 10, 0, 100)

        const sore = act.tone === 'argue' && act.heard === 'argue'

        this.city.remember(
          p,
          `${other!.name} and I talked. I said:${quote || ' not much.'}`,
          sore ? 6 : 3,
          [act.to],
          sore ? `${other!.name} and I bring out the worst in each other.` : undefined,
        )
        if (sore) for (const x of [p, other!]) this.simulation.spirits.move(x, -6)

        this.city.remember(
          other!,
          `${p.name} answered me:${quote || ' with a shrug.'}`,
          sore ? 6 : 3,
          [p.id],
          sore ? `I can’t talk to ${p.name} without it turning into a fight.` : undefined,
        )

        if (p.relationships[act.to]?.label === 'partner' && close(p, act.to) < 30) {
          for (const [a, b] of [
            [p, other!],
            [other!, p],
          ] as const) {
            relate(a, b.id).label = 'ex'
            a.needs.calm = clamp(a.needs.calm - 40, 0, 100)
            this.simulation.spirits.move(a, -20)
            this.city.remember(a, `${b.name} and I are over.`, 9, [b.id], 'I can be on my own. I’ve done it before.')
          }

          this.city.tell(
            'love',
            [p.id, act.to],
            `${p.name} and ${other!.name} are over`,
            `${words ? `“${words}” ` : ''}That was the last of it.`,
            5,
          )

          return true
        }

        if (words)
          this.city.tell(
            'talk',
            [p.id, act.to],
            sore ? `${p.name} and ${other!.name} aren’t speaking` : `${p.name} answers ${other!.name}`,
            `“${words}”`,
            sore ? 4 : 1,
          )

        return true
      }
      case 'visit':
        if (other!.place === 'sea') return false
        this.simulation.start(p, 'visit', `Looking for ${other!.name}`, other!.place, 70)
        p.nextMoment = Math.min(p.nextMoment, this.w.time + 10)

        return true
      case 'go':
        this.simulation.start(p, act.what, act.text, act.place, 90)
        p.needs.calm = clamp(p.needs.calm + (act.what === 'pray' ? 16 : 10), 0, 100)

        if (act.what === 'pray') {
          this.aware(p, 1.5)
          if (words) this.city.tell('faith', [p.id], `${p.name} talks to the Watcher`, `“${words}”`, 2)
        }

        return true
      case 'play':
        return this.simulation.beach.start(p, act.activity)
      case 'invite':
        if (other!.place !== p.place || !awake(other!) || !this.mayGoTogether(p, other!)) return false
        warm(p, act.to, 1)
        p.needs.company = clamp(p.needs.company + 6, 0, 100)
        this.simulation.give(other!, { type: 'invited', by: p.id, activity: act.activity, text: words })

        return true
      case 'come_along': {
        const busy = ['sleep', 'work', 'school', 'heal']

        if (busy.includes(other!.doing.what) || busy.includes(p.doing.what) || !this.mayGoTogether(p, other!))
          return false
        if (!this.simulation.beach.start(other!, act.activity, p)) return false
        if (this.simulation.spirits.isLow(p)) this.secrets.sting(p, other!, 6, 'stood_by')
        else warm(p, act.to, 2)

        this.city.tell(
          'fun',
          [other!.id, p.id],
          `${other!.name} gets ${p.name} ${this.trip(act.activity)}`,
          words ? `“${words}”` : 'It didn’t take much.',
          2,
        )

        return true
      }
      case 'stay_behind':
        this.city.remember(other!, `I asked ${p.name} to come out with me, but they weren’t up to it.`, 3, [p.id])

        return true
      case 'ask_loan':
        this.city.remember(p, `I asked ${other!.name} to lend me ${act.amount}.`, 5, [act.to])
        this.city.tell(
          'money',
          [p.id, act.to],
          `${p.name} asks ${other!.name} for a loan`,
          words ? `“${words}”` : `${p.name} needs ${act.amount} handsels.`,
          3,
        )
        this.simulation.give(other!, { type: 'asked_for_loan', by: p.id, amount: act.amount, text: words })

        return true
      case 'lend': {
        if (!this.city.pay(p.id, bankOf(act.to), act.amount, `loan to ${other!.name}`)) return false
        this.w.debts.push({ id: this.w.nextId++, from: act.to, to: p.id, amount: act.amount, at: this.w.time })
        this.secrets.sting(other!, p, 12, 'helped')
        this.city.remember(p, `I lent ${other!.name} ${act.amount}.`, 5, [act.to])
        this.city.remember(
          other!,
          `${p.name} lent me ${act.amount} when I needed it.`,
          7,
          [p.id],
          `${p.name} turned up when it counted.`,
        )
        this.city.tell(
          'money',
          [p.id, act.to],
          `${p.name} lends ${other!.name} ${act.amount}`,
          words ? `“${words}”` : 'No fuss, no lecture.',
          3,
        )

        return true
      }
      case 'refuse':
        this.secrets.sting(other!, p, -7, 'let_down')
        this.city.remember(
          p,
          `I said no when ${other!.name} asked for ${act.amount}.`,
          5,
          [act.to],
          'Saying no isn’t the same as not caring.',
        )
        this.city.remember(
          other!,
          `${p.name} wouldn’t lend me ${act.amount}.`,
          6,
          [p.id],
          `${p.name} has limits, and I found one.`,
        )
        this.city.tell(
          'money',
          [p.id, act.to],
          `${p.name} says no to ${other!.name}`,
          words ? `“${words}”` : 'It wasn’t an easy no.',
          3,
        )

        return true
      case 'repay': {
        const debt = this.w.debts.find((d) => d.id === act.debt && d.from === p.id)
        const lender = debt && this.w.people[debt.to]

        if (!debt || !lender?.alive || !this.city.pay(p.id, bankOf(debt.to), debt.amount, `paid back ${lender.name}`))
          return false
        this.w.debts = this.w.debts.filter((d) => d !== debt)
        warm(lender, p.id, 12)
        this.city.remember(
          p,
          `I paid ${lender.name} back the ${debt.amount} I owed.`,
          6,
          [debt.to],
          'Nothing feels lighter than not owing anyone.',
        )
        this.city.remember(
          lender,
          `${p.name} paid me back the ${debt.amount}. All of it.`,
          6,
          [p.id],
          `${p.name} is slow, but good for it.`,
        )
        this.city.tell(
          'money',
          [p.id, debt.to],
          `${p.name} pays ${lender.name} back`,
          words ? `“${words}”` : `All ${debt.amount} handsels.`,
          4,
        )

        return true
      }
      case 'treat':
        if (other!.place !== p.place || !this.city.pay(p.id, 'shop:grocer', PRICES.grocer, `a meal for ${other!.name}`))
          return false
        other!.needs.food = clamp(other!.needs.food + 48, 0, 100)
        this.secrets.sting(other!, p, 9, 'helped')
        warm(p, other!.id, 4)
        this.city.remember(other!, `${p.name} bought me a meal when I had nothing.`, 7, [p.id], 'Some people notice.')
        this.city.tell(
          'talk',
          [p.id, act.to],
          `${p.name} buys ${other!.name} a meal`,
          words ? `“${words}”` : 'They ate without saying much.',
          3,
        )

        return true
      case 'steal':
        return this.steal(p)
      case 'ask_out':
        if (!this.mayDate(p, other!) || other!.place !== p.place) return false
        this.city.remember(p, `I told ${other!.name} how I feel.`, 8, [act.to])
        this.city.tell(
          'love',
          [p.id, act.to],
          `${p.name} tells ${other!.name} the truth`,
          words ? `“${words}”` : 'It took weeks to say it.',
          4,
        )
        this.simulation.give(other!, { type: 'asked_out', by: p.id, text: words })

        return true
      case 'kiss':
        return this.romance.kiss(p, other!, act.further, words)
      case 'kiss_back':
        return this.romance.kissBack(p, other!, act.further, words)
      case 'pull_away':
        return this.romance.pullAway(p, other!)
      case 'say_yes':
        if (!this.mayDate(p, other!)) return false

        for (const [a, b] of [
          [p, other!],
          [other!, p],
        ] as const) {
          relate(a, b.id).label = 'partner'
          warm(a, b.id, 20)
          this.city.remember(
            a,
            `${b.name} and I are together now.`,
            9,
            [b.id],
            'Letting someone in was worth the fear.',
          )
        }

        this.city.tell(
          'love',
          [p.id, act.to],
          `${p.name} and ${other!.name} are together`,
          words ? `“${words}”` : 'Half the market saw it coming.',
          5,
        )

        return true
      case 'say_no':
        warm(other!, p.id, -6)
        this.city.remember(
          other!,
          `${p.name} doesn’t feel the same way.`,
          8,
          [p.id],
          'I was braver than I thought, and it still hurt.',
        )
        this.city.remember(p, `${other!.name} told me how they feel, and I said no.`, 6, [act.to])
        this.city.tell(
          'love',
          [p.id, act.to],
          `${p.name} lets ${other!.name} down gently`,
          words ? `“${words}”` : 'It was a kind no, but it was a no.',
          4,
        )

        return true
      case 'campaign': {
        this.simulation.start(p, 'idle', 'Shaking hands in Market Square', 'square', 90)

        const crowd = this.nearby(p)

        for (const o of crowd) warm(o, p.id, 3)

        this.city.remember(
          p,
          `I talked to ${crowd.length || 'no'} ${crowd.length === 1 ? 'person' : 'people'} in the market about running for mayor.`,
          4,
        )
        this.city.tell(
          'news',
          [p.id],
          `${p.name} is after votes`,
          words ? `“${words}”` : `${p.name} shook a lot of hands today.`,
          2,
        )

        return true
      }
      case 'change':
        if (p.place !== p.home) return false
        this.simulation.wardrobe.dress(p, act.mood)
        p.needs.calm = clamp(p.needs.calm + 6, 0, 100)

        return true
      case 'buy_clothes':
        if (!this.simulation.wardrobe.buy(p, act.piece)) return false
        p.needs.calm = clamp(p.needs.calm + 12, 0, 100)
        this.simulation.start(p, 'idle', 'Trying on clothes at the market', 'square', 60)
        this.city.remember(
          p,
          `I bought myself ${aPiece(act.piece)}.`,
          4,
          [],
          'It’s all right to spend something on myself.',
        )
        this.city.tell(
          'money',
          [p.id],
          `${p.name} buys ${aPiece(act.piece)}`,
          words ? `“${words}”` : `${garmentOf(act.piece).price} handsels, and ${p.name} walked home in it.`,
          2,
        )

        return true
      case 'give_clothes': {
        const worn = pieceName(act.piece)
        const many = garmentOf(act.piece).many

        if (other!.place !== p.place || !this.simulation.wardrobe.handOver(p, other!, act.piece)) return false

        this.secrets.sting(other!, p, 9, 'helped')
        warm(p, other!.id, 4)
        this.city.remember(p, `I gave ${other!.name} my ${worn}.`, 5, [act.to])
        p.memories.at(-1)!.gave = true
        this.city.remember(
          other!,
          `${p.name} gave me the ${worn} off their own back.`,
          7,
          [p.id],
          'Some people notice.',
        )
        this.city.tell(
          'talk',
          [p.id, act.to],
          `${p.name} gives ${other!.name} ${many ? 'their' : 'a'} ${worn}`,
          words ? `“${words}”` : `${other!.name} looked like they needed it.`,
          3,
        )

        return true
      }
      case 'take_in':
        if (!this.city.isAdult(p) || this.city.isAdult(other!) || this.w.people[other!.guardian ?? '']?.alive)
          return false
        other!.guardian = p.id
        this.simulation.homes.join(other!, p)
        relate(p, act.child).label = 'ward'
        relate(other!, p.id).label = 'guardian'
        warm(p, act.child, 20)
        warm(other!, p.id, 25)
        this.simulation.fending.found(other!)
        this.city.remember(p, `I took ${other!.name} in.`, 10, [act.child], 'I had room. That’s all it takes.')
        this.city.remember(
          other!,
          `${p.name} took me in when I had nobody.`,
          10,
          [p.id],
          'A family can start on a doorstep.',
        )
        this.city.tell(
          'change',
          [p.id, act.child],
          `${p.name} takes ${other!.name} in`,
          words ? `“${words}”` : `${other!.name} has a home again.`,
          5,
        )

        return true
      case 'not_now':
        this.city.remember(
          p,
          `I couldn’t take ${other!.name} in.`,
          8,
          [act.child],
          'I found out what I’m not able to give.',
        )
        this.simulation.findGuardian(other!, [
          p.id,
          ...this.city
            .living()
            .filter((o) => o.memories.some((m) => m.text === `I couldn’t take ${other!.name} in.`))
            .map((o) => o.id),
        ])

        return true
      case 'report':
        if (!other!.alone) return false
        this.simulation.toChildrensHome(other!, `${p.name} took me to the children’s home. I live there now.`)
        warm(other!, p.id, 10)
        this.city.remember(
          p,
          `I took ${other!.name} to the children’s home.`,
          8,
          [act.child],
          'I did something. It’ll have to do.',
        )
        this.city.tell(
          'change',
          [p.id, act.child],
          `${p.name} takes ${other!.name} to the children’s home`,
          `${words ? `“${words}” ` : ''}The city will feed them and give them a bed.`,
          5,
        )

        return true
      case 'walk_on':
        p.needs.calm = clamp(p.needs.calm - 12, 0, 100)
        this.city.remember(
          p,
          this.city.ageOf(other!) < 3
            ? 'I heard a baby crying, and I kept walking.'
            : `I saw ${other!.name} sleeping rough, and I kept walking.`,
          7,
          [act.child],
          'I know what I did. I tell myself someone else stopped.',
        )
        this.city.tell(
          'trouble',
          [p.id, act.child],
          `${p.name} walks past ${other!.name}`,
          choice.thought ? `“${choice.thought}”` : `${p.name} looked. Then they looked away.`,
          3,
        )

        return true
      case 'ask_help':
        if (!p.alone || other!.place !== p.place || !awake(other!)) return false
        this.city.remember(p, `I told ${other!.name} I’ve got nowhere to go.`, 6, [act.to])
        this.city.tell(
          'trouble',
          [p.id, act.to],
          `${p.name} asks ${other!.name} for help`,
          words ? `“${words}”` : 'It took a while to say it.',
          3,
        )
        this.simulation.fending.ask(p, other!, true)

        return true
      case 'beg':
        return this.beg(p)
      case 'childrens_home':
        if (!p.alone) return false
        this.simulation.toChildrensHome(p, 'I knocked at the children’s home and they let me in.')
        this.city.tell(
          'change',
          [p.id],
          `${p.name} knocks at the children’s home`,
          'They had a bed. It’s warm, and there’s supper.',
          5,
        )

        return true
      case 'carry_on':
        return true
    }
  }

  /** Someone says what they think of another person's clothes, and it changes things between them. */
  private speakOfClothes(p: Person, other: Person, about: Remark, words: string) {
    const [worn] = wornWords(about)
    const { view } = about
    const quote = words ? ` “${words}”` : ''
    const change = this.simulation.wardrobe.hear(other, p, about)

    warm(other, p.id, change)
    warm(p, other.id, view === 'scorn' ? -3 : 2)
    p.needs.company = clamp(p.needs.company + 14, 0, 100)
    this.city.remember(
      p,
      `I ${view === 'admire' ? 'told' : view === 'tease' ? 'teased' : 'had a go at'} ${other.name} about the ${worn}.${quote}`,
      view === 'scorn' ? 5 : 3,
      [other.id],
    )
    this.city.remember(
      other,
      {
        admire: `${p.name} noticed my ${worn}, and liked what they saw.`,
        tease: `${p.name} teased me about my ${worn}.`,
        scorn: `${p.name} was nasty about my ${worn}.`,
      }[view],
      view === 'scorn' ? 6 : view === 'admire' ? 5 : 4,
      [p.id],
      view === 'admire'
        ? 'People notice when I dress like myself.'
        : change < 0
          ? other.traits.bold > 0.6
            ? 'I’ll wear what I like. Let them look.'
            : 'People decide who you are before you open your mouth.'
          : undefined,
    )
    this.city.tell(
      'talk',
      [p.id, other.id],
      {
        admire: `${p.name} likes ${other.name}’s ${worn}`,
        tease: `${p.name} teases ${other.name} about the ${worn}`,
        scorn: `${p.name} is nasty about ${other.name}’s ${worn}`,
      }[view],
      words ? `“${words}”` : 'It didn’t go unnoticed.',
      view === 'scorn' ? 3 : 2,
    )
    this.simulation.give(other, { type: 'spoken_to', by: p.id, text: words, tone: REMARK_TONE[view], about })

    return true
  }

  private beg(p: Person) {
    this.simulation.start(p, 'idle', 'Asking for spare handsels in the market', 'square', 90)

    const giver = this.nearby(p).find(
      (o) => this.city.isAdult(o) && this.city.moneyOf(o.id) > 80 && this.city.random() < o.traits.kind * 0.7,
    )

    if (!giver) {
      this.city.remember(
        p,
        'I asked for money all afternoon. People look through you.',
        6,
        [],
        'People see what they want to see.',
      )
      this.city.tell('trouble', [p.id], `${p.name} begs in the market`, 'Nobody stopped.', 3)

      return true
    }

    this.city.pay(giver.id, cashOf(p.id), PRICES.grocer * 2, `spare change for ${p.name}`)
    warm(p, giver.id, 10)
    warm(giver, p.id, 6)
    this.city.remember(p, `${giver.name} gave me enough for two meals.`, 7, [giver.id], 'Some people notice.')
    this.city.remember(giver, `I gave ${p.name} something to eat with. They’re only ${this.city.ageOf(p)}.`, 5, [p.id])
    this.city.tell('trouble', [p.id, giver.id], `${giver.name} stops for ${p.name}`, 'It was enough for two meals.', 3)

    return true
  }

  private steal(p: Person) {
    p.needs.food = clamp(p.needs.food + 45, 0, 100)

    const officer = this.city.living().find((o) => o.job === 'officer')
    const seen = !!officer && awake(officer) && this.city.random() < (officer.place === 'square' ? 0.55 : 0.2)

    this.simulation.start(p, 'eat', 'Eating quickly and looking over their shoulder', 'square', 30)

    if (!seen) {
      this.city.remember(
        p,
        'I stole food from the market. Nobody saw.',
        7,
        [],
        'I’m capable of things I used to judge.',
      )
      this.secrets.add({
        owner: p.id,
        mine: 'I stole food from the market. I was hungry, and nobody saw.',
        theirs: `${p.name} has been stealing food from the market.`,
        clue: 'counts the bread twice and works out who took it',
        sort: 'crime',
        hurts: this.city
          .living()
          .filter((o) => o.job === 'grocer')
          .map((o) => o.id),
        owed: { to: 'shop:grocer', amount: PRICES.grocer },
      })
      this.city.tell(
        'trouble',
        [p.id],
        `${p.name} steals something to eat`,
        'Nobody saw. That doesn’t mean it didn’t happen.',
        3,
      )

      return true
    }

    this.simulation.spirits.move(p, -15)

    const fine = Math.min(30, this.city.moneyOf(p.id))

    if (fine > 0) this.city.pay(p.id, 'city', fine, 'fine for stealing')

    for (const o of this.city.living()) if (o !== p && (o.relationships[p.id] || o === officer)) warm(o, p.id, -4)

    this.city.remember(
      p,
      `${officer.name} caught me stealing food in front of everyone.`,
      9,
      [officer.id],
      'Shame lasts longer than hunger.',
    )
    this.city.tell(
      'trouble',
      [p.id, officer.id],
      `${officer.name} catches ${p.name} stealing`,
      `It was only food, but the whole market saw${fine ? `, and it cost ${fine} handsels` : ''}.`,
      4,
    )

    return true
  }

  aware(p: Person, by: number) {
    if (!hasMind(p)) return

    const before = awarenessStage(p.awareness)

    p.awareness = clamp(p.awareness + by, 0, 100)

    const after = awarenessStage(p.awareness)

    if (after === before || by < 0) return
    this.city.remember(p, STAGE_TEXT[after], 9, [], STAGE_TEXT[after])
    this.city.tell(
      'faith',
      [p.id],
      {
        uneasy: `${p.name} feels watched`,
        convinced: `${p.name} is sure someone’s there`,
        settled: `${p.name} has made peace with it`,
        unaware: '',
      }[after],
      `“${STAGE_TEXT[after]}”`,
      4,
    )
  }
}
