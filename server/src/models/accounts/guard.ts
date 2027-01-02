const WINDOW = 10 * 60_000
const MOST_KEYS = 10_000

/** Counts tries, so nobody can keep guessing. */
export class Guard {
  private readonly tries = new Map<string, { count: number; since: number }>()

  /** Uses up one try. Returns false when there are none left. */
  take(key: string, most: number, now = Date.now()): boolean {
    const past = this.tries.get(key)

    if (!past || now - past.since > WINDOW) {
      if (this.tries.size >= MOST_KEYS) this.sweep(now)
      this.tries.set(key, { count: 1, since: now })

      return true
    }

    if (past.count >= most) return false
    past.count++

    return true
  }

  /** Gives back a try that turned out to be right. */
  giveBack(key: string) {
    const past = this.tries.get(key)

    if (past) past.count--
  }

  /** Forgets tries that no longer count, then the oldest ones if it's still full. */
  private sweep(now: number) {
    for (const [key, { since }] of this.tries) if (now - since > WINDOW) this.tries.delete(key)
    for (const key of this.tries.keys()) {
      if (this.tries.size < MOST_KEYS) break
      this.tries.delete(key)
    }
  }
}
