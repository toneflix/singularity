import type { StoryEvent } from '@singularity/shared'
import type { Person } from './world.ts'

/** Whose private story someone can see, by character id. */
export interface Sight {
  /** The characters they watch over. */
  mine: string[]
  /** Everyone whose PERSONALITY.MD they can read. */
  readable: string[]
}

/** Their own handler can look in on them at home, and so can that handler's fellows. */
export const canWatch = (p: Person, handler: string, fellows: ReadonlySet<string>) =>
  !!p.handler && (p.handler === handler || fellows.has(p.handler))

/** Their own handler can read it, and so can that handler's fellows unless it's been kept private. */
export const canRead = (p: Person, handler: string, fellows: ReadonlySet<string>) =>
  canWatch(p, handler, fellows) && (p.handler === handler || !p.keepsPersonality)

export function sightOf(people: Person[], handler: string, fellows: ReadonlySet<string>): Sight {
  return {
    mine: people.filter((p) => p.handler === handler).map((p) => p.id),
    readable: people.filter((p) => canRead(p, handler, fellows)).map((p) => p.id),
  }
}

/** Whether an event belongs in someone's Story. */
export function canSee({ private: kind, who }: StoryEvent, { mine, readable }: Sight) {
  if (kind === 'secret') return who.some((id) => mine.includes(id))
  if (kind === 'personality') return who.some((id) => readable.includes(id))

  return true
}
