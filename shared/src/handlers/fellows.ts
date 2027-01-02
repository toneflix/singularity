import type { StoryEvent } from '../types.ts'

/** What handlers who've connected are called, and what one sends to ask. */
export const FELLOW_WORDS = { one: 'Fellow Watcher', many: 'Fellow Watchers', request: 'watch request' } as const

/** The fewest letters that can be searched for. */
export const FELLOW_SEARCH_MIN = 2
export const FELLOWS_PER_PAGE = 20
/** How many requests a handler can have waiting at once. */
export const REQUESTS_MAX = 20
/** How long after a no before the same handler can be asked again, in real days. */
export const REQUEST_REST_DAYS = 7

/** "asked" means you're waiting for them. "asking" means they're waiting for you. */
export type Tie = 'none' | 'asked' | 'asking' | 'fellow'

export interface HandlerView {
  name: string
  /** The id of their picture. */
  picture: string | null
  tie: Tie
  /** The ids of the living characters they watch over. Empty unless they're a fellow. */
  living: string[]
}

export const FELLOW_LISTS = ['fellows', 'asking', 'asked', 'found'] as const
export type FellowList = (typeof FELLOW_LISTS)[number]

export interface FellowQuery {
  list: FellowList
  /** The start of a name. Only used for "found". */
  search: string
  /** Where the last page ended, or empty for the first one. */
  after: string
}

export interface FellowPage extends FellowQuery {
  handlers: HandlerView[]
  /** What to send as `after` for the next page. */
  next: string | null
}

export const TIE_ACTS = ['ask', 'accept', 'decline', 'takeBack', 'part'] as const
export type TieAct = (typeof TIE_ACTS)[number]

/** A fellow's characters, and what they've been up to. */
export interface FellowLife {
  name: string
  living: string[]
  gone: string[]
  /** Oldest first. */
  events: StoryEvent[]
  /** Set when these come before events that were already sent. */
  before: number | null
  more: boolean
}

/** An event the way a fellow sees it, or null when it's private. */
export function asFellowsSee({ because: _, ...event }: StoryEvent): StoryEvent | null {
  const hidden = event.kind === 'money' || (event.private && event.private !== 'personality')

  return hidden ? null : event
}
