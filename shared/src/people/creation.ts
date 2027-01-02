import type { Outfit } from './clothes.ts'
import type { PlaceId } from '../city/places.ts'
import type { Draft, Section } from './personality.ts'
import type { Tribe } from '../types.ts'

export const NAME_MAX = 20
export const TIES_MAX = 4
export const SKILLS_MAX = 2
export const START_MONEY_MAX = 5000
export const TRUST_MAX = 5000
export const STORY_MAX = 200
export const OLDEST_START = 85
/** How long a baby can last with nobody, in game days. */
export const BABY_DAYS = 3

export type Pronoun = 'she' | 'he' | 'they'

export const STAGES = [
  { id: 'baby', name: 'Baby', from: 0, to: 2, start: 0 },
  { id: 'child', name: 'Child', from: 3, to: 12, start: 8 },
  { id: 'teen', name: 'Teen', from: 13, to: 17, start: 15 },
  { id: 'adult', name: 'Adult', from: 18, to: 64, start: 27 },
  { id: 'elder', name: 'Elder', from: 65, to: OLDEST_START, start: 68 },
] as const

export type StageId = (typeof STAGES)[number]['id']

export const stageOf = (age: number) => STAGES.findLast((s) => age >= s.from) ?? STAGES[0]

export const LOOKS = {
  face: ['soft', 'strong'],
  skin: ['fair', 'tan', 'brown', 'deep'],
  eyes: ['round', 'almond', 'hooded'],
  iris: ['brown', 'green', 'blue'],
  nose: ['button', 'long', 'broad'],
  hair: ['curls', 'short', 'crop', 'long', 'bob', 'bun', 'none'],
  hairColour: ['black', 'brown', 'auburn', 'blonde', 'grey'],
  height: ['short', 'average', 'tall'],
  build: ['slim', 'average', 'athletic', 'muscular', 'broad'],
} as const

export type Look = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] } & { beard: boolean }
export type Build = Look['build']

export const PLAIN_LOOK: Look = {
  face: 'soft',
  skin: 'brown',
  eyes: 'round',
  iris: 'brown',
  nose: 'button',
  hair: 'curls',
  hairColour: 'black',
  height: 'average',
  build: 'average',
  beard: false,
}

const BODY: Record<Build, { lift: number; stamina: number; speed: number; appetite: number }> = {
  slim: { lift: 15, stamina: 60, speed: 90, appetite: 0.9 },
  average: { lift: 25, stamina: 60, speed: 65, appetite: 1 },
  athletic: { lift: 40, stamina: 90, speed: 85, appetite: 1.1 },
  muscular: { lift: 70, stamina: 55, speed: 50, appetite: 1.2 },
  broad: { lift: 45, stamina: 65, speed: 35, appetite: 0.95 },
}

const LOADS: [kg: number, name: string][] = [
  [60, 'A loaded crate'],
  [40, 'A full suitcase, twice over'],
  [25, 'A sack of flour'],
  [15, 'A big bag of shopping'],
  [5, 'A schoolbag'],
  [0, 'A favourite toy'],
]

export interface Abilities {
  lift: number
  load: string
  strength: number
  stamina: number
  speed: number
  /** How quickly they get hungry, where 1 is ordinary. */
  appetite: number
}

/** What someone's body can do, from their build, height and age. */
export function abilities(look: Pick<Look, 'build' | 'height'>, age: number): Abilities {
  const body = BODY[look.build]
  const years = age < 3 ? 0.04 : age < 18 ? 0.2 + (age - 3) * 0.045 : age < 50 ? 1 : Math.max(0.45, 1 - (age - 50) / 70)
  const height = { short: 0.9, average: 1, tall: 1.1 }[look.height]
  const lift = Math.max(1, Math.round(body.lift * years * height))
  const pace = age < 3 ? 0.1 : age < 18 ? 0.6 + age / 45 : years

  return {
    lift,
    load: LOADS.find(([kg]) => lift >= kg)![1],
    strength: Math.min(100, Math.round((lift / 77) * 100)),
    stamina: Math.round(body.stamina * pace),
    speed: Math.round(body.speed * pace),
    appetite: body.appetite,
  }
}

export const buildsFor = (age: number): readonly Build[] =>
  age < 18 ? LOOKS.build.filter((b) => b !== 'muscular') : LOOKS.build

export const TRIBES: Record<Tribe, { story: string; habits: string }> = {
  Tidekin: { story: 'First to settle the harbour', habits: 'Sea festivals and blunt speech' },
  Railborn: { story: 'Came on the first train', habits: 'Always on time, slow to say goodbye' },
  Hillward: { story: 'Built the upper town', habits: 'Gardens and good manners' },
  Lanternfolk: { story: 'Kept the lights on in the first blackout', habits: 'Night markets and long stories' },
}

export const SKILLS = {
  lifting: { name: 'Heavy lifting', about: 'Docks and hard work' },
  fixing: { name: 'Fixing things', about: 'Power and water' },
  caring: { name: 'Looking after people', about: 'Clinic and school' },
  selling: { name: 'Selling', about: 'Shops and the Anchor' },
  numbers: { name: 'Numbers', about: 'The bank and City Hall' },
  moving: { name: 'Getting around', about: 'Trams and parcels' },
} as const

export type Skill = keyof typeof SKILLS

/** How someone under 18 is related to whoever looks after them. */
export const GUARDIANS = {
  parent: { name: 'Their parent', gap: 18 },
  aunt: { name: 'Their aunt or uncle', gap: 0 },
  grandparent: { name: 'Their grandparent', gap: 36 },
  guardian: { name: 'A family friend', gap: 0 },
} as const

export type GuardianKind = keyof typeof GUARDIANS

export const TIES = {
  friend: 'Friend',
  sibling: 'Brother or sister',
  partner: 'Partner',
} as const

export type TieKind = keyof typeof TIES

export const CLUES = {
  locket: 'A silver locket',
  letter: 'A sealed letter',
  birthmark: 'A birthmark people would recognise',
} as const

export type Clue = keyof typeof CLUES

export interface NewLife {
  name: string
  surname: string
  pronoun: Pronoun
  age: number
  /** Leave it out and the city decides. */
  tribe: Tribe | null
  look: Look
  outfit: Outfit
  /** Only for under-18s. With nobody, they start on their own. */
  guardian: { id: string; as: GuardianKind } | null
  ties: { id: string; as: TieKind }[]
  preset: PresetId
  /** The first PERSONALITY.MD. */
  markdown: string
  home: PlaceId
  skills: Skill[]
  bank: number
  cash: number
  trust: { amount: number; clue: Clue; story: string } | null
}

interface Preset {
  name: string
  about: string
  drive: string
  weakness: string
  /** Kind, bold, honest, social, faith, ambition. */
  traits: [number, number, number, number, number, number]
  file: Record<Section, string[]>
  /** What they want while they're still young. */
  young: string[]
}

export const PRESETS = {
  builder: {
    name: 'Builder',
    about: 'Always making something',
    drive: 'Make something that lasts',
    weakness: 'Neglects people',
    traits: [0.5, 0.55, 0.7, 0.35, 0.3, 0.75],
    file: {
      core: ['I want to leave something behind that still works when I’m gone.', 'If I start it, I finish it.'],
      traits: [
        'Patient with things, less patient with people.',
        'I sketch on receipts, napkins and my own hand.',
        'I talk in short sentences and point a lot.',
      ],
      beliefs: [
        'You can tell who someone is by what they fix.',
        'Talk is cheap and nails aren’t.',
        'I’ll have time for people once this is done.',
      ],
      goals: ['Build something in Saltmere people will use every day.', 'Own a proper set of tools.'],
    },
    young: ['Build a den nobody can find.', 'Take the clock apart and get it back together.'],
  },
  caretaker: {
    name: 'Caretaker',
    about: 'Puts others first',
    drive: 'Protect others',
    weakness: 'Forgets their own needs',
    traits: [0.92, 0.4, 0.7, 0.6, 0.5, 0.3],
    file: {
      core: ['Nobody I love goes hungry while I’m here.', 'I can’t walk past someone who’s hurting.'],
      traits: [
        'Gentle, watchful, always carrying snacks.',
        'I say I’m fine. I’m often not.',
        'I ask three questions before I answer one.',
      ],
      beliefs: [
        'People are kinder when they’ve eaten.',
        'If I stop looking after everyone, something will break.',
        'Resting is for when the work’s done.',
      ],
      goals: ['Make a home where anyone can knock.', 'Learn to ask for help before I fall over.'],
    },
    young: ['Look after something small and keep it alive.', 'Make sure nobody eats lunch alone.'],
  },
  hustler: {
    name: 'Hustler',
    about: 'Could sell you anything',
    drive: 'Get rich, whatever the hour',
    weakness: 'Cuts corners',
    traits: [0.35, 0.8, 0.25, 0.85, 0.2, 0.95],
    file: {
      core: ['I’m never going to be poor.', 'I always have another way out.'],
      traits: [
        'Quick, charming, first to the punchline.',
        'I remember names, birthdays and who owes me.',
        'I call everyone “my friend”, even the ones who aren’t.',
      ],
      beliefs: [
        'Everything’s for sale if you ask nicely.',
        'Rules are for people with time to read them.',
        'Money can’t leave you, only people can.',
      ],
      goals: ['Save my first ten thousand handsels.', 'Own a place on Harbour Row and rent out the rest.'],
    },
    young: ['Sell something to every kid at school.', 'Have more pocket money than any grown-up I know.'],
  },
  dreamer: {
    name: 'Dreamer',
    about: 'Head in the clouds',
    drive: 'Create and be understood',
    weakness: 'Bad with money',
    traits: [0.7, 0.35, 0.65, 0.45, 0.75, 0.35],
    file: {
      core: ['I see things other people walk past.', 'I’d rather be broke than pretend.'],
      traits: [
        'Tender, forgetful, late for good reasons.',
        'I hum when I’m worried.',
        'I explain things with stories instead of facts.',
      ],
      beliefs: [
        'Somewhere there’s a person who’ll get it straight away.',
        'Money goes where it likes.',
        'The sea is trying to tell us something.',
      ],
      goals: ['Finish one thing and show it to somebody.', 'See the sunrise from Highvesper.'],
    },
    young: ['Draw every house on the hill.', 'Find out where the boats go at night.'],
  },
  skeptic: {
    name: 'Skeptic',
    about: 'Says “prove it” a lot',
    drive: 'Find out what is really true',
    weakness: 'Trusts nobody',
    traits: [0.45, 0.6, 0.85, 0.35, 0.08, 0.6],
    file: {
      core: ['I won’t say I believe something when I don’t.', 'I’d rather know, even if it hurts.'],
      traits: [
        'Sharp, funny when I’m nervous, slow to trust.',
        'I notice what people leave out.',
        'I answer questions with questions.',
      ],
      beliefs: [
        'Most rules exist because someone was lazy.',
        'If it sounds too good, somebody’s being paid.',
        'People only leave the ones who trusted them.',
      ],
      goals: ['Find out who really runs this city.', 'Trust one person all the way.'],
    },
    young: ['Catch a grown-up in a lie.', 'Be the first person off the first train to Orefall.'],
  },
  peacemaker: {
    name: 'Peacemaker',
    about: 'Hates a fight',
    drive: 'Keep everyone together',
    weakness: 'Avoids hard truths',
    traits: [0.82, 0.2, 0.42, 0.75, 0.5, 0.25],
    file: {
      core: ['I keep the people I love in the same room.', 'I’ve never won an argument and I’m proud of it.'],
      traits: [
        'Calm, warm, good at changing the subject.',
        'I apologise for things I didn’t do.',
        'I put the kettle on when voices go up.',
      ],
      beliefs: [
        'Most fights are two tired people.',
        'Some truths can wait until after supper.',
        'If I’m easy to be around, they’ll stay.',
      ],
      goals: ['Get two people who hate each other to share a table.', 'Say what I really think, just once.'],
    },
    young: ['Have a birthday where nobody shouts.', 'Be friends with everyone on the tram.'],
  },
  rebel: {
    name: 'Rebel',
    about: 'Never liked being told',
    drive: 'Break unfair rules',
    weakness: 'Picks too many fights',
    traits: [0.55, 0.95, 0.75, 0.6, 0.15, 0.65],
    file: {
      core: ['I don’t kneel, and I don’t watch others made to.', 'I say it to your face or not at all.'],
      traits: [
        'Loud, loyal, allergic to queues.',
        'I pick the fight first and the reason later.',
        'I swear when I’m happy too.',
      ],
      beliefs: [
        'Nobody hands you anything. You take it back.',
        'A rule that only hurts poor people isn’t a rule, it’s a trick.',
        'If I back down once, I’ll never stop.',
      ],
      goals: ['Get one unfair law thrown out.', 'Find people worth standing next to.'],
    },
    young: ['Get the school bell changed.', 'Climb something I’ve been told not to.'],
  },
  loner: {
    name: 'Loner',
    about: 'Happy on their own',
    drive: 'Be left in peace',
    weakness: 'Has no help in a crisis',
    traits: [0.45, 0.4, 0.7, 0.08, 0.35, 0.3],
    file: {
      core: ['My own company has always been enough.', 'I don’t owe anyone an explanation.'],
      traits: [
        'Quiet, steady, gone before the end of the party.',
        'I know the city best at five in the morning.',
        'I use as few words as will do the job.',
      ],
      beliefs: [
        'People are noisy, and mostly about themselves.',
        'If you need nobody, nobody can let you down.',
        'The sea’s the only one that listens properly.',
      ],
      goals: ['A small place with a door that locks and a window on the water.', 'Go a whole week without small talk.'],
    },
    young: ['Have a hiding place that’s only mine.', 'Learn the names of all the boats.'],
  },
} as const satisfies Record<string, Preset>

export type PresetId = keyof typeof PRESETS

/** A first PERSONALITY.MD from a ready-made one, a little different each time. */
export function sketch(preset: PresetId, age: number, random: () => number = Math.random): Draft {
  const { file, young }: Preset = PRESETS[preset]
  const some = (lines: string[], count: number) => {
    const left = [...lines]

    while (left.length > count) left.splice(Math.floor(random() * left.length), 1)

    return left
  }

  const lines = (texts: string[], locked = false) => texts.map((text) => ({ text, locked }))

  return {
    core: lines(file.core, true),
    traits: lines(some(file.traits, 2)),
    beliefs: lines(some(file.beliefs, 2)),
    goals: lines(age < 18 ? young : file.goals),
  }
}
