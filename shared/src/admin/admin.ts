import type { Interval, Membership, Plan, PlanDraft } from '../payments/plans.ts'
import type { Permission, Role, RoleDraft } from './roles.ts'

export const ADMIN_ROWS = 25
export const ADMIN_SEARCH_MAX = 80
/** How many days count as lately on the overview. */
export const LATELY_DAYS = 30

export interface HandlerQuery {
  /** Part of a name or an email address. */
  search: string
  /** A role's slug, or empty for any. */
  role: string
  suspended: boolean
  /** Where the last page ended, or empty for the first one. */
  after: string
}

/** What someone in the admin area asks for. */
export type AdminAsk =
  | { do: 'overview' }
  | ({ do: 'handlers' } & HandlerQuery)
  | { do: 'handler'; id: string }
  | { do: 'setRole'; id: string; role: string }
  | { do: 'suspend'; id: string; on: boolean }
  /** Removes a handler's bio and picture. */
  | { do: 'clearProfile'; id: string }
  /** Puts a handler on a plan for free. The default plan ends what they were given. */
  | { do: 'give'; id: string; plan: string; cycles: number }
  | { do: 'roles' }
  | { do: 'saveRole'; slug: string | null; draft: RoleDraft }
  | { do: 'removeRole'; slug: string }
  | { do: 'plans' }
  | { do: 'savePlan'; id: string | null; draft: PlanDraft }
  | { do: 'removePlan'; id: string }
  | { do: 'payments'; after: string }

/** What someone needs for each thing they can ask. Any one of them is enough. */
export const ADMIN_NEEDS: Record<AdminAsk['do'], Permission[]> = {
  overview: ['overview.view'],
  handlers: ['handlers.view', 'handlers.manage', 'subscriptions.manage'],
  handler: ['handlers.view', 'handlers.manage', 'subscriptions.manage'],
  setRole: ['handlers.manage'],
  suspend: ['handlers.manage'],
  clearProfile: ['handlers.manage'],
  give: ['subscriptions.manage'],
  roles: ['roles.manage'],
  saveRole: ['roles.manage'],
  removeRole: ['roles.manage'],
  plans: ['plans.manage'],
  savePlan: ['plans.manage'],
  removePlan: ['plans.manage'],
  payments: ['payments.view'],
}

export interface Money {
  amount: number
  currency: string
}

export interface Overview {
  handlers: { total: number; lately: number; suspended: number }
  characters: { living: number; watched: number; room: number }
  /** How many handlers are on each plan now, apart from the default one. */
  plans: { name: string; paid: number; given: number }[]
  /** What came in lately, before Flutterwave's fees. */
  income: Money[]
  checkout: 'off' | 'sandbox' | 'live'
}

export interface HandlerRow {
  id: string
  name: string
  email: string | null
  /** A role's slug. */
  role: string
  suspended: boolean
  joined: number | null
}

export interface HandlerListing extends HandlerQuery {
  handlers: HandlerRow[]
  /** What to send as `after` for the next page. */
  next: string | null
}

/** One handler's page. */
export interface HandlerFile {
  handler: HandlerRow
  you: boolean
  bio: string
  /** The id of their picture. */
  picture: string | null
  membership: Membership
  characters: { id: string; name: string }[]
  /** The roles whoever's looking may give them. Empty when they can't change it. */
  roles: { slug: string; name: string }[]
  /** Whether whoever's looking may suspend them, let them back in or clear their profile. */
  mayManage: boolean
  /** The plans whoever's looking may put them on. Empty when they can't. */
  plans: Pick<Plan, 'id' | 'name' | 'isDefault' | 'interval' | 'every'>[]
}

export type RoleRow = Role & { handlers: number }
export type PlanRow = Plan & { handlers: number }

export const PAYMENT_STATES = { started: 'Not finished', paid: 'Paid', failed: 'Didn’t go through', refunded: 'Refunded' } as const
export type PaymentState = keyof typeof PAYMENT_STATES

export interface PaymentRow extends Money {
  id: string
  handler: string
  /** The plan or the set from the shop. */
  what: string
  /** How long it pays for, when it's a plan. */
  period: { interval: Interval; frequency: number } | null
  state: PaymentState
  at: number
}

export type AdminAnswer =
  | { page: 'overview'; overview: Overview }
  | { page: 'handlers'; listing: HandlerListing; roles: { slug: string; name: string }[] }
  | { page: 'handler'; file: HandlerFile }
  /** `saved` is the one that was just saved. */
  | { page: 'roles'; roles: RoleRow[]; saved: string | null }
  | { page: 'plans'; plans: PlanRow[]; saved: string | null }
  | { page: 'payments'; payments: PaymentRow[]; after: string; next: string | null }

