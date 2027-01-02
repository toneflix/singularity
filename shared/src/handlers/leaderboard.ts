import type { StandingId } from '../people/standing.ts'

export const LEADERS_PER_PAGE = 20

/** A handler's place, going by what the town makes of the characters they watch over. */
export interface LeaderView {
  /** Counted from 1. */
  place: number
  name: string
  yours: boolean
  /** The step their characters are on, on average. */
  standing: StandingId
  /** The id of their picture. */
  picture: string | null
  /** The name of their character with the best standing. */
  best: string
  /** How many living characters they watch over. */
  living: number
}

export interface LeaderPage {
  /** Counted from 0. */
  page: number
  pages: number
  /** How many handlers have a place. */
  handlers: number
  leaders: LeaderView[]
  /** The place of whoever's asking, if they have one. */
  yours: number | null
}
