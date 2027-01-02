import type { Tie } from './fellows.ts'
import type { PersonGlance } from '../types.ts'

export const BIO_MAX = 160
/** How wide and tall a handler's picture is. */
export const PICTURE_SIZE = 160
/** The largest picture, in bytes. */
export const PICTURE_MAX = 10 * 1024
export const PROFILE_PEOPLE = 12

/** What everyone who's signed in can see about a handler. */
export interface HandlerProfile {
  name: string
  yours: boolean
  bio: string
  /** The id of their picture, which is at /pictures/ followed by the id. */
  picture: string | null
  tie: Tie
  /** Their place on the leaderboard, counted from 1. */
  place: number | null
  /** How many living characters they watch over. */
  living: number
  /** One page of them. */
  people: PersonGlance[]
  /** Counted from 0. */
  page: number
  pages: number
}
