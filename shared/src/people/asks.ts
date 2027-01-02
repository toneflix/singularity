import { GUARDIANS, type GuardianKind, type Look } from './creation.ts'
import type { Outfit } from './clothes.ts'

/** How many questions a handler can have waiting at once. */
export const ASKS_MAX = 10
/** How many questions can wait about one character. */
export const ASKS_PER_PERSON = 5
/** How long a question waits for an answer, in real days. */
export const ASK_DAYS = 7

/** What one handler's character can become to another's, once they've both started living here. */
export const KINSHIPS = {
  friend: 'Friend',
  sibling: 'Brother or sister',
  parent: 'Parent',
  child: 'Son or daughter',
  aunt: 'Aunt or uncle',
  niece: 'Niece or nephew',
  grandparent: 'Grandparent',
  grandchild: 'Grandchild',
} as const

export type Kinship = keyof typeof KINSHIPS

/** Newcomers can also arrive as somebody's partner, or into a family friend's care. */
export type TieAs = Kinship | 'partner' | 'guardian' | 'ward'

/** The younger side of each family tie. */
export const YOUNGER = {
  parent: 'child',
  aunt: 'niece',
  grandparent: 'grandchild',
  guardian: 'ward',
} as const satisfies Record<GuardianKind, TieAs>

/** Which family tie this is, and whether it's the older side. Null for friends, siblings and partners. */
export function familySide(as: TieAs): { kind: GuardianKind; elder: boolean } | null {
  if (Object.hasOwn(GUARDIANS, as)) return { kind: as as GuardianKind, elder: true }

  const kind = (Object.keys(YOUNGER) as GuardianKind[]).find((k) => YOUNGER[k] === as)

  return kind ? { kind, elder: false } : null
}

/** Whether someone of one age could be this to someone of another. Partners have rules of their own. */
export function agesFit(as: TieAs, age: number, other: number) {
  const side = familySide(as)

  if (!side) return as !== 'friend' || Math.min(age, other) >= 3

  const [elder, younger] = side.elder ? [age, other] : [other, age]

  return elder >= 18 && elder - younger >= GUARDIANS[side.kind].gap
}

/** Whether two ages could be a couple: both adults, and neither too young for the other. */
export const couldPair = (a: number, b: number) => a >= 18 && b >= 18 && Math.min(a, b) >= Math.max(a, b) / 2 + 7

/** "late" means nobody answered in time. */
export type AskState = 'waiting' | 'yes' | 'no' | 'late'

/** A question from one handler to another, as either of them sees it. */
export interface AskView {
  id: number
  /** It's for you to answer. */
  incoming: boolean
  /** The character of the handler who's asking. The id is null until they're born. */
  who: { id: string | null; name: string; age: number }
  with: { id: string; name: string }
  /** What `who` would be to `with`, such as "sister". */
  word: string
  /** Someone who'll only arrive if the answer is yes. */
  newcomer: { look: Look; outfit: Outfit } | null
  state: AskState
  /** Why it couldn't happen after all. */
  problem: string | null
}
