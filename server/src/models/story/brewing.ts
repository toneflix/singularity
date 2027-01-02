import { DAY, dayOf, type Brewing } from '@singularity/shared'
import type { Decisions } from './moments.ts'
import { spark } from './moments.ts'
import { hasMind, inTheirWords, type City } from '../game/world.ts'

interface Warm extends Brewing {
  heat: number
}

const MOST = 8

/** Finds what's unfinished between people, so there's always something to watch for. */
export class Unfinished {
  private readonly city: City
  private readonly decisions: Decisions

  constructor(city: City, decisions: Decisions) {
    this.city = city
    this.decisions = decisions
  }

  /** Everything unfinished, hottest first. */
  all(): Brewing[] {
    return [...this.secrets(), ...this.feuds(), ...this.romances(), ...this.money(), ...this.aims(), ...this.vote()]
      .sort((a, b) => b.heat - a.heat)
      .map(({ heat: _, ...b }) => b)
  }

  /** What one handler gets to see. Another handler's business stays private unless one of theirs is in it. */
  seenBy(handler: string, all = this.all()): Brewing[] {
    const { people } = this.city.state

    return all
      .filter(({ id, who }) => {
        const watchers = who.map((x) => people[x]?.handler)

        return id === 'vote' || watchers.includes(handler) || watchers.every((w) => !w)
      })
      .slice(0, MOST)
  }

  private secrets(): Warm[] {
    const { people } = this.city.state

    return this.decisions.secrets.live().flatMap((s) => {
      const knower = s.knownBy.map((id) => people[id]).find((p) => p?.alive && hasMind(p))

      if (!knower) return []

      const inDark = s.hurts.find((id) => people[id]?.alive && !s.knownBy.includes(id))

      return {
        id: `secret-${s.id}`,
        who: [knower.id, s.owner],
        title: `${knower.name} knows about ${this.city.nameOf(s.owner)}`,
        text: `${s.theirs}${inDark ? ` ${this.city.nameOf(inDark)} still has no idea.` : ''}`,
        heat: 80 + s.knownBy.length * 5,
      }
    })
  }

  private feuds(): Warm[] {
    return this.pairs((a, b) => a <= -20 && b <= 0).map(({ a, b, sum }) => ({
      id: `feud-${a.id}-${b.id}`,
      who: [a.id, b.id],
      title: `${a.name} can’t stand ${b.name}`,
      text: inTheirWords(a.relationships[b.id]!.because ?? (a.relationships[b.id]!.note || 'I don’t need a reason.')),
      heat: 40 - sum / 2,
    }))
  }

  private romances(): Warm[] {
    return this.pairs((a, b) => a >= 58 && b >= 40)
      .filter(({ a, b }) => spark(a, b) && this.decisions.mayDate(a, b))
      .map(({ a, b, sum }) => ({
        id: `love-${a.id}-${b.id}`,
        who: [a.id, b.id],
        title: `${a.name} might be falling for ${b.name}`,
        text: 'Neither of them has said it yet.',
        heat: 30 + sum / 4,
      }))
      .sort((x, y) => y.heat - x.heat)
      .slice(0, 2)
  }

  /** Every two people whose feelings for each other fit, whoever feels which way. */
  private pairs(fits: (a: number, b: number) => boolean) {
    const people = this.city.living()
    const order = new Map(people.map((p, i) => [p.id, i]))

    return people.flatMap((a, i) =>
      Object.keys(a.relationships).flatMap((id) => {
        const at = order.get(id)

        if (at === undefined || at === i) return []

        const b = people[at]!

        if (at < i && b.relationships[a.id]) return []
        if (!hasMind(a) && !hasMind(b)) return []

        const [x, y] = [a.relationships[b.id]!.closeness, b.relationships[a.id]?.closeness ?? 0]

        return fits(x, y) ? [{ a, b, sum: x + y }] : fits(y, x) ? [{ a: b, b: a, sum: x + y }] : []
      }),
    )
  }

  private money(): Warm[] {
    const { debts, time } = this.city.state

    return [
      ...debts
        .filter((d) => time - d.at > 5 * DAY)
        .map((d) => ({
          id: `debt-${d.id}`,
          who: [d.from, d.to],
          title: `${this.city.nameOf(d.from)} still owes ${this.city.nameOf(d.to)}`,
          text: `${d.amount} handsels, for ${Math.floor((time - d.at) / DAY)} days now.`,
          heat: 30 + (time - d.at) / DAY,
        })),
      ...this.city
        .living()
        .filter((p) => p.overdueRent > 0)
        .map((p) => ({
          id: `rent-${p.id}`,
          who: [p.id],
          title: `${p.name} can’t make the rent`,
          text: `${p.overdueRent} handsels behind.${p.address && p.overdueRent >= 400 ? ' The keys could be next.' : ''}`,
          heat: 50 + p.overdueRent / 20,
        })),
    ]
  }

  private aims(): Warm[] {
    return this.city.living().flatMap((p) => {
      const aim = this.decisions.aims.glance(p)

      if (!aim || aim.done || aim.progress < 0.7 || aim.progress >= 1) return []

      return {
        id: `aim-${p.id}`,
        who: [p.id],
        title: `${p.name} is nearly there`,
        text: `${aim.text}. ${aim.detail}.`,
        heat: 45 * aim.progress,
      }
    })
  }

  private vote(): Warm[] {
    const days = (24 - (dayOf(this.city.state.time) % 48) + 48) % 48
    const running = this.decisions.running()

    if (days > 8 || running.length < 2) return []

    return [
      {
        id: 'vote',
        who: running.map((p) => p.id).slice(0, 2),
        title: days ? `${days} ${days === 1 ? 'day' : 'days'} until the vote` : 'It’s voting day',
        text: `${running.map((p) => p.name).join(' or ')} for mayor.`,
        heat: 90 - days * 5,
      },
    ]
  }
}
