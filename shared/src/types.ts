import type { AskView } from './people/asks.ts'
import type { PlaceId } from './city/places.ts'
import type { ThingView } from './property/belongings.ts'
import type { Outfit, Owned } from './people/clothes.ts'
import type { Look, Skill } from './people/creation.ts'
import type { Embrace } from './people/embraces.ts'
import type { HomeModelId } from './property/property.ts'
import type { Personality } from './people/personality.ts'
import type { SpiritsId } from './people/spirits.ts'
import type { StandingView } from './people/standing.ts'
import type { Riding, VehicleView } from './property/vehicles.ts'
import type { Exposure, Outlook, Season, Weather } from './city/weather.ts'

/** "npc" runs on code alone. "smart_npc" uses AI. "character" belongs to a handler and uses AI. */
export type Kind = 'character' | 'smart_npc' | 'npc'
export type Tribe = 'Tidekin' | 'Railborn' | 'Hillward' | 'Lanternfolk'
export type Awareness = 'unaware' | 'uneasy' | 'convinced' | 'settled'
export type NeedName = 'food' | 'rest' | 'company' | 'calm'
export type Needs = Record<NeedName, number>

export function awarenessStage(score: number): Awareness {
  return score < 25 ? 'unaware' : score < 55 ? 'uneasy' : score < 85 ? 'convinced' : 'settled'
}

export const lifeStage = (age: number) =>
  age < 3 ? 'Baby' : age < 13 ? 'Child' : age < 18 ? 'Teen' : age < 65 ? 'Adult' : 'Elder'

export interface Relationship {
  id: string
  /** What the other person is to them, such as "son" or "landlady". */
  label: string
  /** -100 (enemies) to 100 (would do anything for them). */
  closeness: number
  note: string
  /** The last big thing that happened between them. */
  because?: string
}

export interface Memory {
  id: number
  at: number
  text: string
  /** 1 (small) to 10 (life changing). */
  weight: number
  about: string[]
}

export interface Debt {
  id: number
  from: string
  to: string
  amount: number
  at: number
}

export type EventKind = 'talk' | 'money' | 'work' | 'faith' | 'trouble' | 'change' | 'news' | 'love' | 'fun'

/** A secret, a line of PERSONALITY.MD, or how someone feels inside. */
export type Privacy = 'secret' | 'personality' | 'feeling'

export interface StoryEvent {
  id: number
  at: number
  kind: EventKind
  who: string[]
  title: string
  text: string
  /** 1 (background) to 5 (everyone should hear about this). */
  weight: number
  /** What led to this, when there's a reason worth knowing. */
  because?: string
  /** What it gives away, when that isn't for everyone. */
  private?: Privacy
}

/** Something unfinished between people that could come to a head. */
export interface Brewing {
  id: string
  who: string[]
  title: string
  text: string
}

export interface AimGlance {
  text: string
  /** 0 to 1. */
  progress: number
  detail: string
  done: boolean
}

export interface SecretGlance {
  id: number
  text: string
  /** Names of the people who know, apart from the person it belongs to. */
  knownBy: string[]
  out: boolean
}

/** Where someone lives and what they own. */
export interface LivingView {
  /** Null for a shared room, the children's home or nowhere. */
  home: { id: string; name: string; model: HomeModelId } | null
  /** Who they pay, or null when they own it or live with someone who pays. */
  landlord: { id: string | null; name: string } | null
  rent: number
  overdue: number
  owner: boolean
  with: string[]
  /** Who’s in at the moment. */
  inside: { id: string; name: string; asleep: boolean }[]
  /** What they own and rent out, or could. */
  lets: { id: string; name: string; rent: number; tenant: string | null }[]
}

/** What everyone can see on the map. */
export interface PersonGlance {
  id: string
  name: string
  kind: Kind
  age: number
  job: string
  place: PlaceId
  doing: string
  asleep: boolean
  alive: boolean
  yours: boolean
  /** A living character nobody is watching over. */
  free: boolean
  low: NeedName | null
  bubble: { text: string; at: number } | null
  look: Look
  wearing: Outfit
  /** What the weather is doing to them, if it's getting to them. */
  exposure: Exposure | null
  /** Set while someone under 18 has nobody. `until` is when a baby’s time runs out. */
  alone: { until: number | null } | null
  single: boolean
  /** What they came in, or null when they walked. */
  riding: Riding | null
  /** The home they live in. Only sent to their own handler and that handler's fellows. */
  address: string | null
}

/** What someone's busy with. */
export type Pursuit = 'sleep' | 'work' | 'eat' | 'school' | 'idle' | 'visit' | 'pray' | 'rest' | 'heal' | 'travel' | 'play'

/** Inside a home, for the handlers of the people who live there. */
export interface IndoorsView {
  id: string
  /** Whoever's in, and what they're busy with. */
  people: (PersonGlance & {
    what: Pursuit
    /** Who they're curled up with. */
    close: string | null
  })[]
  things: ThingView[]
  /** Couples making out here. */
  embraces: Embrace[]
}

/** What a handler sees when they open someone's page. The private parts are empty unless the character is theirs. */
export interface PersonDetail extends PersonGlance {
  surname: string
  tribe: Tribe
  health: number
  needs: Needs
  bank: number
  cash: number
  home: string
  living: LivingView
  /** The vehicles they own or have on hire. */
  vehicles: VehicleView[]
  mind: 'basic' | 'full' | 'none'
  awareness: Awareness
  thought: string
  relationships: (Relationship & { name: string; owes: number; owed: number })[]
  memories: Memory[]
  personality: Personality | null
  /** Whether their handler's fellows can read PERSONALITY.MD. */
  personalityShared: boolean
  traits: string[]
  aim: AimGlance | null
  secrets: SecretGlance[]
  /** What they know about other people. */
  knows: { id: number; about: string; text: string }[]
  whispersLeft: number
  skills: Skill[]
  wardrobe: Owned[]
  /** Everything in their home, and what they have packed away. */
  belongings: ThingView[]
  /** How they’ve been feeling lately. Babies don’t have one. */
  spirits: SpiritsId | null
  /** What the town makes of them. Children aren't judged. */
  standing: StandingView | null
  /** What’s left in a hidden trust fund, and whether anyone has found it. */
  trust: { amount: number; found: boolean } | null
}

export interface CityGlance {
  time: number
  /** The year the world began in. */
  baseYear: number
  speed: number
  treasury: number
  handlerCash: number
  /** How many people are alive. */
  living: number
  /** How many more characters this world has room for. */
  room: number
  /** How many more characters this handler can watch over. */
  slots: number
  /** Every handsel in the world. It never changes, because money only moves. */
  supply: number
  brewing: Brewing[]
  /** Questions from other handlers, and the ones this handler has asked. */
  asks: AskView[]
  weather: Weather & { season: Season; outlook: Outlook[] }
  ai: { provider: string; model: string; used: number; limit: number; resting: boolean }
}
