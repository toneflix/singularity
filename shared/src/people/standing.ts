/** What a town makes of someone, from the bottom up. Each step starts at its score out of 100. */
export const STANDINGS = [
  { id: 'looked_down', from: 0, name: 'Looked down on' },
  { id: 'overlooked', from: 32, name: 'Overlooked' },
  { id: 'ordinary', from: 45, name: 'One of the crowd' },
  { id: 'respected', from: 60, name: 'Respected' },
  { id: 'looked_up', from: 75, name: 'Looked up to' },
] as const

export type StandingId = (typeof STANDINGS)[number]['id']

/** Children younger than this aren't judged. */
export const STANDING_AGE = 13

export const standingAt = (score: number) => STANDINGS.findLast((s) => score >= s.from) ?? STANDINGS[0]

export interface StandingView {
  id: StandingId
  /** What's helping or hurting most, in a few words each. */
  reasons: { text: string; good: boolean }[]
}
