import type { Plan } from '../payments/plans.ts'

export const HANDLER_NAME_MIN = 3
export const HANDLER_NAME_MAX = 24
export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 200
export const EMAIL_MAX = 254
/** How many digits we send in an email. */
export const CODE_LENGTH = 8

/** Other places people can sign in with. */
export const SERVICES = { google: 'Google', kweela: 'Kweela' } as const
export type Service = keyof typeof SERVICES

/** What someone sends to get a key to the world. */
export type Entry =
  | { t: 'ways' }
  /** The plans this world offers, for people without an account. */
  | { t: 'offers' }
  | { t: 'signup'; name: string; email: string; password: string; code: string; adult: boolean }
  | { t: 'confirm'; ticket: string; digits: string }
  | { t: 'signin'; name: string; password: string }
  | { t: 'forgot'; email: string }
  | { t: 'reset'; ticket: string; digits: string; password: string }
  | { t: 'recover'; name: string; recovery: string; password: string }
  | { t: 'leave'; service: Service }
  | { t: 'arrive'; ticket: string; key: string }
  | { t: 'join'; ticket: string; key: string; name: string; code: string; adult: boolean }

/** How this world lets people in. */
export interface Ways {
  /** People sign up with an email address, and get codes sent to it. */
  email: boolean
  /** People need an access code to create an account. */
  code: boolean
  services: Service[]
}

/** The ways one handler can sign in. */
export interface Methods {
  email: string | null
  password: boolean
  /** The ones they've connected. */
  services: Service[]
  /** The ones this world has. */
  offered: Service[]
}

/** A way back in. `recovery` is only there when a new recovery code has been made. */
export interface Pass {
  name: string
  token: string
  recovery: string | null
}

export type EntryAnswer =
  | { t: 'denied'; reason: string }
  | { t: 'ways'; ways: Ways }
  | { t: 'offers'; plans: Plan[] }
  | { t: 'pass'; pass: Pass }
  /** A code is on its way by email. `ticket` goes back with it. */
  | { t: 'sent'; ticket: string }
  /** Where to go to sign in somewhere else. `key` proves it's the same browser coming back. */
  | { t: 'go'; url: string; key: string }
  /** They've signed in somewhere else, but don't have an account here yet. */
  | { t: 'newcomer'; service: Service; name: string }
