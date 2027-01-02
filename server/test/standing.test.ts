import { YEAR, outfit, type Outfit } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Game } from '../src/models/game/game.ts'
import { Mind } from '../src/services/ai/mind.ts'
import { makeGame } from './fake.ts'

const SHARP = outfit({ top: 'shirt white', bottom: 'trousers navy', shoes: 'loafers black', jacket: 'blazer navy' })
const SCRUFFY = outfit({ top: 'hoodie grey', bottom: 'shorts grey', shoes: 'trainers white' })

/** Has the town look at someone in the same clothes, day after day. */
function wearFor(g: Game, id: string, wearing: Outfit, days: number) {
  for (let i = 0; i < days; i++) {
    g.w.people[id]!.wearing = wearing
    g.simulation.standing.daily()
  }

  return g.simulation.standing.score(g.w.people[id]!)
}

describe('standing', () => {
  it('rises when someone dresses well and falls when they look scruffy', () => {
    const sharp = makeGame()
    const scruffy = makeGame()
    const before = sharp.simulation.standing.score(sharp.w.people.sol!)

    expect(scruffy.simulation.standing.score(scruffy.w.people.sol!)).toBe(before)

    const up = wearFor(sharp, 'sol', SHARP, 20)
    const down = wearFor(scruffy, 'sol', SCRUFFY, 20)

    expect(up).toBeGreaterThan(before + 3)
    expect(down).toBeLessThan(before - 3)
  })

  it('barely moves after a single good outfit', () => {
    const g = makeGame()
    const before = g.simulation.standing.score(g.w.people.sol!)

    expect(Math.abs(wearFor(g, 'sol', SHARP, 1) - before)).toBeLessThan(3)
  })

  it('counts being liked for more than clothes', () => {
    const g = makeGame()

    for (const o of g.city.living())
      if (o.id !== 'sol') o.relationships.sol = { id: 'sol', label: 'friend', closeness: 80, note: '' }

    const liked = wearFor(g, 'sol', SCRUFFY, 30)

    for (const o of g.city.living()) if (o.relationships.sol) o.relationships.sol.closeness = -80

    expect(liked).toBeGreaterThan(wearFor(g, 'sol', SHARP, 30))
  })

  it('treats the right clothes for the job as smart', () => {
    const g = makeGame()
    const p = g.w.people.sol!
    const dressed = outfit({
      top: 'shirt white',
      bottom: 'trousers navy',
      shoes: 'loafers black',
      jacket: 'apron white',
    })

    p.wearing = dressed
    p.job = null

    const idle = g.simulation.wardrobe.polish(p)

    p.job = 'baker'
    expect(g.simulation.wardrobe.polish(p)).toBeGreaterThan(idle)
  })

  it('only colours first impressions for people who care about status', () => {
    const g = makeGame()
    const { standing } = g.simulation
    const p = g.w.people.nia!
    const other = g.w.people.joss!

    p.relationships = {}
    other.standing = { score: 85, id: 'looked_up' }
    Object.assign(p.traits, { ambition: 0.9, kind: 0.3 })
    expect(standing.impression(p, other)).toBeGreaterThan(0)

    other.standing = { score: 20, id: 'looked_down' }
    expect(standing.impression(p, other)).toBeLessThan(0)

    p.traits.kind = 0.9
    expect(standing.impression(p, other)).toBe(0)
  })

  it('leaves children out of it', () => {
    const g = makeGame()
    const sami = g.w.people.sami!

    expect(g.city.ageOf(sami)).toBeLessThan(13)
    wearFor(g, 'sami', SCRUFFY, 5)
    expect(sami.standing).toBeUndefined()
    expect(g.simulation.standing.view(sami)).toBeNull()

    sami.born = g.w.time - 14 * YEAR
    g.simulation.standing.daily()
    expect(g.simulation.standing.view(sami)).toBeTruthy()
  })

  it('tells the handler once when someone moves up a step', () => {
    const g = makeGame()
    const p = g.w.people.ada!

    p.standing = { score: 50, id: 'ordinary' }
    for (const o of g.city.living())
      if (o !== p) o.relationships.ada = { id: 'ada', label: 'friend', closeness: 70, note: '' }
    g.city.takeOutbox()

    const before = g.simulation.standing.score(p)
    const after = wearFor(g, 'ada', SHARP, 30)
    const told = g.city
      .takeOutbox()
      .events.filter((e) => e.who[0] === 'ada' && /^People (respect|look up to) Ada/.test(e.title))

    expect(after).toBeGreaterThan(before)
    expect(new Set(told.map((e) => e.title)).size).toBe(told.length)
    expect(told.length).toBeGreaterThan(0)
  })

  it('makes ambitious people without respect want smarter clothes', () => {
    const g = makeGame()
    const { wardrobe } = g.simulation
    const p = g.w.people.raj!
    const blazer = { slot: 'jacket', kind: 'blazer', colour: 'navy' } as const

    p.standing = { score: 35, id: 'overlooked' }

    const wants = wardrobe.longing(p, blazer)

    p.standing = { score: 80, id: 'looked_up' }
    expect(wants).toBeGreaterThan(wardrobe.longing(p, blazer))
  })

  it('tells the AI where someone stands', () => {
    const g = makeGame()
    const p = g.w.people.raj!

    p.standing = { score: 80, id: 'looked_up' }

    const ask = new Mind(g.city, g.decisions).momentAsk(p, { type: 'free' }, [])

    expect(ask.user).toContain('People in town look up to you.')
  })
})
