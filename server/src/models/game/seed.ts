import type { Kind, Line, Personality, PlaceId, Section, Tribe } from '@singularity/shared'
import { HOUR, YEAR } from '@singularity/shared'
import { City, bankOf, cashOf, type JobId, type Person, type Traits, type World } from './world.ts'

interface Start {
  id: string
  name: string
  surname: string
  pronoun: Person['pronoun']
  age: number
  tribe: Tribe
  home: PlaceId
  job: JobId | null
  bank: number
  cash: number
  traits: [kind: number, bold: number, honest: number, social: number, faith: number, ambition: number]
  file?: Record<Section, string[]>
  guardian?: string
  knows?: [id: string, label: string, closeness: number, note: string][]
  memories?: [text: string, weight: number, about: string[]][]
}

const CHARACTERS: Start[] = [
  {
    id: 'ada',
    name: 'Ada',
    surname: 'Marlowe',
    pronoun: 'she',
    age: 34,
    tribe: 'Hillward',
    home: 'harbour_row',
    job: 'baker',
    bank: 420,
    cash: 90,
    traits: [0.8, 0.5, 0.85, 0.6, 0.4, 0.6],
    file: {
      core: ['I would never leave a child behind.', 'I tell the truth, even when it hurts.'],
      traits: ['Stubborn, warm, up before everyone else.', 'I count money twice and still worry.'],
      beliefs: ['I can fix anyone if I try hard enough.', 'Owing people is worse than being hungry.'],
      goals: ['A real bakery, with a door and a bell.', 'Keep Sami in school.'],
    },
    knows: [
      ['sami', 'son', 95, 'My whole heart. Eats like a horse.'],
      ['tomas', 'friend', 55, 'Kind, and always short of money.'],
      ['edda', 'landlady', 30, 'Fair, but she never forgets a date.'],
      ['iris', 'friend', 40, 'Makes me laugh when I shouldn’t.'],
    ],
    memories: [
      ['Tomas borrowed 120 from me and said it was only until Friday.', 6, ['tomas']],
      ['Sami asked why we don’t have a shop with a door.', 5, ['sami']],
    ],
  },
  {
    id: 'sami',
    name: 'Sami',
    surname: 'Marlowe',
    pronoun: 'he',
    age: 9,
    tribe: 'Hillward',
    home: 'harbour_row',
    job: null,
    bank: 0,
    cash: 6,
    guardian: 'ada',
    traits: [0.75, 0.7, 0.6, 0.9, 0.5, 0.3],
    file: {
      core: ['Mum and me are a team.'],
      traits: ['Curious about everything, asks too many questions.', 'Brave until it gets dark.'],
      beliefs: ['Someone up there waves back if you wave first.'],
      goals: ['Ride the train to Orefall on the very first day.', 'Find out who Mei is always writing about.'],
    },
    knows: [
      ['ada', 'mum', 98, 'The best baker in the world.'],
      ['mei', 'friend', 45, 'Nearly a grown-up, but not boring.'],
      ['kofi', 'friend', 40, 'Knows where the water goes.'],
    ],
  },
  {
    id: 'tomas',
    name: 'Tomas',
    surname: 'Reyk',
    pronoun: 'he',
    age: 41,
    tribe: 'Tidekin',
    home: 'mill_street',
    job: 'docker',
    bank: 60,
    cash: 25,
    traits: [0.7, 0.6, 0.35, 0.8, 0.6, 0.35],
    file: {
      core: ['I look after my friends.', 'I lost a brother to the sea and I don’t talk about it.'],
      traits: ['Loud, generous, bad with money.', 'I say “Friday” when I mean “I don’t know”.'],
      beliefs: ['Luck comes round to everyone in the end.'],
      goals: ['Buy a boat of my own.', 'Pay Ada back before she asks again.'],
    },
    knows: [
      ['ada', 'friend', 60, 'She trusted me with money. I hate that I’m late.'],
      ['nia', 'friend', 35, 'Good company at the Anchor.'],
      ['ivo', 'boss', 5, 'Shouts first, thinks later.'],
    ],
    memories: [['I borrowed 120 from Ada and spent half of it on the boat fund.', 6, ['ada']]],
  },
  {
    id: 'edda',
    name: 'Edda',
    surname: 'Voss',
    pronoun: 'she',
    age: 69,
    tribe: 'Railborn',
    home: 'harbour_row',
    job: null,
    bank: 5200,
    cash: 150,
    traits: [0.55, 0.45, 0.8, 0.4, 0.7, 0.3],
    file: {
      core: ['I keep my word and I expect the same.', 'I came on the first train and I will not be rushed.'],
      traits: ['Punctual, dry, softer than I look.', 'I write everything down.'],
      beliefs: ['People show you who they are on rent day.', 'The Watcher helps those who are on time.'],
      goals: ['Leave Harbour Row to someone who deserves it.'],
    },
    knows: [
      ['ada', 'tenant', 35, 'Works hard. The boy is polite.'],
      ['kofi', 'friend', 55, 'The only one who remembers the first winter.'],
      ['raj', 'tenant', 0, 'Charming. I count my spoons after he leaves.'],
    ],
  },
  {
    id: 'mei',
    name: 'Mei',
    surname: 'Lin',
    pronoun: 'she',
    age: 16,
    tribe: 'Lanternfolk',
    home: 'hill_flats',
    job: null,
    bank: 40,
    cash: 30,
    guardian: 'iris',
    traits: [0.5, 0.55, 0.75, 0.45, 0.15, 0.7],
    file: {
      core: ['I won’t say I believe something when I don’t.'],
      traits: ['Sharp, funny when I’m nervous, slow to trust.', 'I notice what people leave out.'],
      beliefs: ['Most rules exist because someone was lazy.'],
      goals: ['Be the first person off the first train to Orefall.', 'Find out who the Steward really is.'],
    },
    knows: [
      ['iris', 'aunt', 60, 'Took me in and never made me say thank you.'],
      ['sami', 'friend', 40, 'Annoying. Would fight someone for him.'],
      ['joss', 'neighbour', 15, 'Explains the power grid if you let him.'],
    ],
  },
  {
    id: 'raj',
    name: 'Raj',
    surname: 'Anand',
    pronoun: 'he',
    age: 38,
    tribe: 'Railborn',
    home: 'harbour_row',
    job: 'clerk',
    bank: 1500,
    cash: 180,
    traits: [0.45, 0.75, 0.4, 0.85, 0.35, 0.95],
    file: {
      core: ['I never want to be poor again.', 'A promise is a tool, and I try to use it well.'],
      traits: ['Charming, restless, always dressed for the next job.'],
      beliefs: ['People vote for whoever remembers their name.', 'A city runs on favours.'],
      goals: ['Become mayor of Saltmere.', 'Get cheaper stalls for the market.'],
    },
    knows: [
      ['iris', 'rival', -10, 'She wants the same chair I do.'],
      ['ada', 'neighbour', 20, 'Half the market listens to her.'],
      ['pell', 'neighbour', 15, 'Useful to be on good terms with.'],
    ],
  },
  {
    id: 'iris',
    name: 'Iris',
    surname: 'Lin',
    pronoun: 'she',
    age: 36,
    tribe: 'Lanternfolk',
    home: 'hill_flats',
    job: 'courier',
    bank: 380,
    cash: 70,
    traits: [0.8, 0.65, 0.75, 0.7, 0.3, 0.7],
    file: {
      core: ['Family is whoever you turn up for.', 'I don’t let people talk over the quiet ones.'],
      traits: ['Quick, funny, hates sitting still.'],
      beliefs: ['Nobody should need permission to eat.'],
      goals: ['Get the council to double the food aid.', 'Give Mei a reason to stay.'],
    },
    knows: [
      ['mei', 'niece', 75, 'Smarter than me and she knows it.'],
      ['ada', 'friend', 45, 'Bakes like an angel, worries like a banker.'],
      ['raj', 'rival', -15, 'All teeth, no plan.'],
      ['nia', 'friend', 30, 'Good listener.'],
    ],
  },
  {
    id: 'kofi',
    name: 'Kofi',
    surname: 'Asante',
    pronoun: 'he',
    age: 66,
    tribe: 'Lanternfolk',
    home: 'mill_street',
    job: 'water',
    bank: 900,
    cash: 60,
    traits: [0.85, 0.3, 0.8, 0.45, 0.85, 0.15],
    file: {
      core: ['I kept the water running through the first blackout, and I’ll keep it running now.'],
      traits: ['Patient, gentle, tells long stories.', 'Forgets his glasses, never a face.'],
      beliefs: ['Someone is listening. I’ve stopped needing to prove it.', 'Most quarrels are hunger wearing a hat.'],
      goals: ['Teach someone young how the pumps work.', 'See Highvesper once before I die.'],
    },
    knows: [
      ['edda', 'friend', 60, 'We came through the first winter together.'],
      ['sami', 'friend', 45, 'Asks the right questions about pipes.'],
      ['joss', 'friend', 35, 'Good hands. Too proud to rest.'],
    ],
  },
  {
    id: 'nia',
    name: 'Nia',
    surname: 'Calloway',
    pronoun: 'she',
    age: 27,
    tribe: 'Tidekin',
    home: 'mill_street',
    job: 'docker',
    bank: 210,
    cash: 40,
    traits: [0.55, 0.85, 0.6, 0.6, 0.2, 0.55],
    file: {
      core: ['I carry my own weight and I don’t beg.'],
      traits: ['Strong, blunt, laughs at the wrong time.', 'I train before work.'],
      beliefs: ['If you want something done, lift it yourself.'],
      goals: ['Be foreman before I’m thirty.', 'Beat Tomas in the pier race.'],
    },
    knows: [
      ['tomas', 'friend', 40, 'A lovely man who should never hold cash.'],
      ['ivo', 'boss', -10, 'He won’t promote me and he won’t say why.'],
      ['joss', 'neighbour', 25, 'Nice smile. Always tired.'],
      ['iris', 'friend', 30, 'Says what I’m thinking.'],
    ],
  },
  {
    id: 'joss',
    name: 'Joss',
    surname: 'Hale',
    pronoun: 'he',
    age: 29,
    tribe: 'Railborn',
    home: 'hill_flats',
    job: 'engineer',
    bank: 520,
    cash: 50,
    traits: [0.65, 0.35, 0.7, 0.35, 0.25, 0.4],
    file: {
      core: ['If I stop, the lights go out. That scares me and I’m proud of it.'],
      traits: ['Careful, shy, over-explains when he’s nervous.'],
      beliefs: ['Asking for help means I wasn’t good enough.'],
      goals: ['Take one whole day off without checking the grid.', 'Say more than hello to Nia.'],
    },
    knows: [
      ['nia', 'neighbour', 35, 'I rehearse what to say and then say “cold today”.'],
      ['kofi', 'like a dad', 45, 'He never says I’m doing it wrong.'],
      ['mei', 'neighbour', 15, 'She actually listens when I explain things.'],
    ],
  },
]

const NPCS: Start[] = [
  {
    id: 'lena',
    name: 'Lena',
    surname: 'Moss',
    pronoun: 'she',
    age: 44,
    tribe: 'Hillward',
    home: 'hill_flats',
    job: 'nurse',
    bank: 600,
    cash: 50,
    traits: [0.9, 0.4, 0.8, 0.5, 0.4, 0.2],
  },
  {
    id: 'pell',
    name: 'Pell',
    surname: 'Dray',
    pronoun: 'he',
    age: 47,
    tribe: 'Railborn',
    home: 'mill_street',
    job: 'officer',
    bank: 500,
    cash: 60,
    traits: [0.4, 0.8, 0.7, 0.4, 0.3, 0.4],
  },
  {
    id: 'bram',
    name: 'Bram',
    surname: 'Holt',
    pronoun: 'he',
    age: 55,
    tribe: 'Hillward',
    home: 'harbour_row',
    job: 'grocer',
    bank: 700,
    cash: 120,
    traits: [0.6, 0.4, 0.6, 0.7, 0.5, 0.3],
  },
  {
    id: 'vera',
    name: 'Vera',
    surname: 'Quill',
    pronoun: 'she',
    age: 39,
    tribe: 'Tidekin',
    home: 'harbour_row',
    job: 'barkeep',
    bank: 480,
    cash: 90,
    traits: [0.6, 0.7, 0.5, 0.95, 0.2, 0.3],
  },
  {
    id: 'ivo',
    name: 'Ivo',
    surname: 'Stark',
    pronoun: 'he',
    age: 51,
    tribe: 'Tidekin',
    home: 'mill_street',
    job: 'foreman',
    bank: 800,
    cash: 80,
    traits: [0.25, 0.85, 0.6, 0.5, 0.2, 0.4],
  },
  {
    id: 'sol',
    name: 'Sol',
    surname: 'Penn',
    pronoun: 'they',
    age: 33,
    tribe: 'Lanternfolk',
    home: 'hill_flats',
    job: 'teacher',
    bank: 350,
    cash: 40,
    traits: [0.85, 0.35, 0.8, 0.6, 0.3, 0.25],
  },
  {
    id: 'otis',
    name: 'Otis',
    surname: 'Finch',
    pronoun: 'he',
    age: 58,
    tribe: 'Railborn',
    home: 'mill_street',
    job: 'tram',
    bank: 450,
    cash: 35,
    traits: [0.6, 0.3, 0.7, 0.65, 0.6, 0.1],
  },
  {
    id: 'dez',
    name: 'Dez',
    surname: 'Darrow',
    pronoun: 'they',
    age: 44,
    tribe: 'Railborn',
    home: 'hill_flats',
    job: 'taxi',
    bank: 380,
    cash: 50,
    traits: [0.55, 0.65, 0.6, 0.9, 0.3, 0.3],
  },
  {
    id: 'cleo',
    name: 'Cleo',
    surname: 'Marsh',
    pronoun: 'she',
    age: 31,
    tribe: 'Tidekin',
    home: 'hill_flats',
    job: 'seller',
    bank: 420,
    cash: 70,
    traits: [0.45, 0.6, 0.5, 0.8, 0.2, 0.55],
  },
]

export const newLines = (texts: string[], locked: boolean, nextId: () => number): Line[] =>
  texts.map((text) => ({ id: nextId(), text, locked }))

/** Creates people, ready to live in a city. */
export class PersonFactory {
  private readonly city: City

  constructor(city: City) {
    this.city = city
  }

  create(s: Start, kind: Kind): Person {
    const w = this.city.state
    const id = () => w.nextId++
    const [kindness, bold, honest, social, faith, ambition] = s.traits
    const traits: Traits = { kind: kindness, bold, honest, social, faith, ambition }
    const personality: Personality | null = s.file
      ? {
          sections: {
            core: newLines(s.file.core, true, id),
            traits: newLines(s.file.traits, false, id),
            beliefs: newLines(s.file.beliefs, false, id),
            goals: newLines(s.file.goals, false, id),
          },
          changes: [],
        }
      : null

    const spread = [...s.id].reduce((a, c) => a + c.charCodeAt(0), 0)

    return {
      id: s.id,
      name: s.name,
      surname: s.surname,
      pronoun: s.pronoun,
      kind,
      tribe: s.tribe,
      born: w.time - s.age * YEAR - (spread % 11) * (YEAR / 12),
      arrived: w.time,
      alive: true,
      home: s.home,
      job: s.job,
      guardian: s.guardian ?? null,
      place: s.home,
      doing: { what: 'sleep', text: 'Fast asleep', since: w.time, until: w.time + HOUR },
      needs: { food: 70, rest: 80, company: 65, calm: 70 },
      health: 90,
      traits,
      personality,
      relationships: Object.fromEntries(
        (s.knows ?? []).map(([k, label, closeness, note]) => [k, { id: k, label, closeness, note }]),
      ),
      memories: (s.memories ?? []).map(([text, weight, about]) => ({
        id: id(),
        at: w.time - 24 * HOUR,
        text,
        weight,
        about,
      })),
      awareness: Math.round(faith * 18),
      thought: '',
      bubble: null,
      nextMoment: w.time + (2 + (spread % 9)) * HOUR,
      waiting: [],
      lastReflection: w.time - (spread % 12) * (YEAR / 12),
      whispers: { day: '', used: 0 },
      aidDay: -1,
      overdueRent: 0,
    }
  }
}

/** Founds Saltmere with its first residents. */
export function newCity(id: string, seed = 20261231): City {
  const w: World = {
    version: 1,
    id,
    time: 6 * HOUR,
    seed,
    nextId: 1,
    people: {},
    accounts: {},
    supply: 0,
    debts: [],
    events: [],
    vacancies: [],
    levy: 0.01,
    mayor: null,
    budget: { day: '', neurons: 0, calls: 0, restUntil: 0 },
  }

  const city = new City(w)
  const people = new PersonFactory(city)

  for (const [list, kind] of [
    [CHARACTERS, 'character'],
    [NPCS, 'npc'],
  ] as const)
    for (const s of list) {
      w.people[s.id] = people.create(s, kind)
      w.accounts[bankOf(s.id)] = s.bank
      w.accounts[cashOf(s.id)] = s.cash
    }

  Object.assign(w.accounts, { city: 24000, 'shop:bakery': 600, 'shop:grocer': 1400, 'shop:bar': 900, handler: 50000 })
  w.debts.push({ id: w.nextId++, from: 'tomas', to: 'ada', amount: 120, at: 0 })
  w.supply = city.totalSupply()

  return city
}
