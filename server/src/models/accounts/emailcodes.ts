import { randomInt } from 'node:crypto'
import { CODE_LENGTH } from '@singularity/shared'
import { digest, same } from './passwords.ts'
import { Shelf } from './shelf.ts'
import { Sorry } from '../../sorry.ts'

const LASTS = 15 * 60_000
const TRIES = 5

interface Waiting<T> {
  digits: string
  tries: number
  /** What the code unlocks, or null when it can never work. */
  thing: T | null
}

/** Things waiting for someone to type in the code we emailed them. */
export class EmailCodes<T> {
  private readonly shelf = new Shelf<Waiting<T>>(LASTS)

  make(thing: T | null): { ticket: string; digits: string } {
    const digits = Array.from({ length: CODE_LENGTH }, () => randomInt(10)).join('')

    return { ticket: this.shelf.put({ digits: digest(digits), tries: 0, thing }), digits }
  }

  /** What the code unlocks. It keeps working until `done`. */
  open(ticket: unknown, typed: unknown): T {
    const waiting = this.shelf.look(ticket)

    if (!waiting || waiting.tries >= TRIES) throw new Sorry('That code has run out. Go back and ask for a new one.')

    waiting.tries++

    const digits = typeof typed === 'string' ? typed.replace(/\D/g, '') : ''

    if (!waiting.thing || !same(digest(digits), waiting.digits))
      throw new Sorry('That code isn’t right. Check the newest email from us.')

    waiting.tries--

    return waiting.thing
  }

  done(ticket: unknown) {
    this.shelf.take(ticket)
  }
}
