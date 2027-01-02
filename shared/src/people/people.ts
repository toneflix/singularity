import type { TieAs } from './asks.ts'
import type { PlaceId } from '../city/places.ts'
import type { PersonGlance } from '../types.ts'

export const PEOPLE_PER_PAGE = 12
export const PEOPLE_SEARCH_MAX = 80

/** Characters with a handler, NPCs, and characters nobody is watching over. */
export const PEOPLE_GROUPS = ['watched', 'npcs', 'unassigned'] as const

export type PeopleGroup = (typeof PEOPLE_GROUPS)[number]

export interface PeopleQuery {
  group: PeopleGroup | 'everyone'
  search: string
  /** Counted from 0. */
  page: number
  /** Only the living who are at this place. */
  at?: PlaceId | null
  /** Only the living who could be this to someone of this age. */
  fits?: { as: TieAs; age: number } | null
}

/** One page of the people who match a search. */
export interface PeoplePage extends PeopleQuery {
  pages: number
  /** How many people match in every group. */
  counts: Record<PeopleGroup, number>
  people: { person: PersonGlance; /** The name of the handler watching over them. */ handler: string | null }[]
}
