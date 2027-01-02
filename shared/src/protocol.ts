import type { Kinship } from './people/asks.ts'
import type { Entry, EntryAnswer, Methods, Service } from './accounts/accounts.ts'
import type { AdminAnswer, AdminAsk } from './admin/admin.ts'
import type { ContentSettings } from './handlers/content.ts'
import type { CrowdView, Gaze } from './city/crowd.ts'
import type { NewLife } from './people/creation.ts'
import type { FellowLife, FellowPage, FellowQuery, HandlerView, TieAct } from './handlers/fellows.ts'
import type { LeaderPage } from './handlers/leaderboard.ts'
import type { HandlerProfile } from './handlers/profiles.ts'
import type { PeoplePage, PeopleQuery } from './people/people.ts'
import type { Checkout, Membership, Quote, Shop } from './payments/plans.ts'
import type { HomeView } from './property/property.ts'
import type { Permission } from './admin/roles.ts'
import type { VehicleView } from './property/vehicles.ts'
import type { CityGlance, IndoorsView, PersonDetail, PersonGlance, StoryEvent } from './types.ts'

export const WHISPER_MAX = 140
export const WHISPERS_PER_DAY = 3
export const GIFT_MAX = 5000

/** The most homes a handler can look inside at once. */
export const PEEK_MAX = 4

export type FromClient =
  | Entry
  | { t: 'hello'; token: string }
  | { t: 'signout' }
  | { t: 'methods' }
  | { t: 'connect'; ticket: string; key: string }
  | { t: 'disconnect'; service: Service }
  | { t: 'content'; content: ContentSettings }
  | { t: 'open'; id: string | null }
  | ({ t: 'people' } & PeopleQuery)
  /** Where this handler is looking on the map. */
  | ({ t: 'look' } & Gaze)
  /** Asks who some people are, such as the ones named in a story. */
  | { t: 'who'; ids: string[] }
  | { t: 'homes' }
  /** Looks inside some homes on the map, or none. */
  | { t: 'peek'; homes: string[] }
  | { t: 'vehicles' }
  /** Buys a vehicle from the showroom for a character. */
  | { t: 'treat'; id: string; vehicle: string }
  | { t: 'story'; before: number }
  | { t: 'whisper'; id: string; text: string }
  | { t: 'gift'; id: string; amount: number }
  | { t: 'personality'; id: string; markdown: string }
  | { t: 'undo'; id: string; change: number }
  /** Lets this handler's fellows read a character's PERSONALITY.MD, or not. */
  | { t: 'share'; id: string; on: boolean }
  | { t: 'claim'; id: string }
  | { t: 'create'; life: NewLife }
  | { t: 'ask'; mine: string; theirs: string; as: Kinship }
  | { t: 'answer'; id: number; yes: boolean }
  | { t: 'dismiss'; id: number }
  | { t: 'draft'; id: number }
  | ({ t: 'fellows' } & FellowQuery)
  /** Changes what this handler and another one are to each other. */
  | { t: 'tie'; name: string; act: TieAct }
  | { t: 'fellow'; name: string; before: number | null }
  | { t: 'leaders'; page: number }
  | { t: 'profile'; name: string; page: number }
  | { t: 'bio'; bio: string }
  /** Swaps this handler's picture for a square one in base64, or removes it. */
  | { t: 'picture'; jpeg: string | null }
  | { t: 'plans' }
  /** Starts paying for a plan. */
  /** `email` is for receipts, and only counts when the account doesn't have one. */
  | { t: 'buy'; plan: string; cycles: number; email: string }
  /** Starts paying for something from the shop, for one of their characters. */
  | { t: 'order'; bundle: string; person: string; email: string }
  /** Starts moving someone who's already paying to another plan, or only says what it would cost. */
  | { t: 'switch'; plan: string; cycles: number; sure: boolean }
  /** Cancels a plan at the end of what's been paid for, or carries on with it after all. */
  | { t: 'renew'; on: boolean }
  /** Starts their plan again on another card. */
  | { t: 'card' }
  /** Says that a checkout went through, so that the server asks Flutterwave about it. */
  | { t: 'paid'; reference: string }
  | { t: 'admin'; ask: AdminAsk }

/** What a handler has and may do. */
export interface Account {
  permissions: Permission[]
  membership: Membership
}

export type FromServer =
  | EntryAnswer
  | { t: 'methods'; methods: Methods }
  | { t: 'content'; content: ContentSettings }
  | {
      t: 'welcome'
      world: string
      handler: string
      content: ContentSettings
      account: Account
      crowd: CrowdView
      city: CityGlance
      events: StoryEvent[]
      /** How many handlers are waiting for an answer. */
      requests: number
    }
  | { t: 'pulse'; crowd: CrowdView; city: CityGlance; events: StoryEvent[] }
  | { t: 'person'; person: PersonDetail }
  | { t: 'people'; page: PeoplePage }
  | { t: 'view'; crowd: CrowdView }
  | { t: 'who'; people: PersonGlance[] }
  | { t: 'homes'; homes: HomeView[] }
  /** What can be seen of the homes this handler is looking inside. Private ones are left out. */
  | { t: 'indoors'; homes: IndoorsView[] }
  | { t: 'vehicles'; vehicles: VehicleView[] }
  | { t: 'older'; events: StoryEvent[] }
  | { t: 'born'; id: string; message: string }
  | { t: 'draft'; life: NewLife }
  | { t: 'fellows'; page: FellowPage }
  /** Something has changed between this handler and another. */
  | { t: 'ties'; requests: number; news: string | null }
  | { t: 'fellow'; life: FellowLife }
  | { t: 'leaders'; board: LeaderPage }
  | { t: 'profile'; profile: HandlerProfile }
  /** Who watches over the character whose page is open. */
  | { t: 'watcher'; of: string; watcher: HandlerView }
  /** Their plan or what they may do has changed. */
  | { t: 'account'; account: Account }
  | { t: 'shop'; shop: Shop }
  | { t: 'checkout'; checkout: Checkout }
  | { t: 'quote'; quote: Quote }
  | { t: 'admin'; answer: AdminAnswer }
  | { t: 'done'; what: FromClient['t']; message: string }
  | { t: 'sorry'; what: FromClient['t']; message: string }
