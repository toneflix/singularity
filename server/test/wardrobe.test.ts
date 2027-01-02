import { CLOTHES, NEEDED, outfit, samePiece } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Game } from '../src/models/game/game.ts'
import { Decisions, type Option } from '../src/models/story/moments.ts'
import { Simulation } from '../src/models/game/sim.ts'
import { Wardrobe } from '../src/models/people/wardrobe.ts'
import type { Person, Traits } from '../src/models/game/world.ts'
import { makeGame, play } from './fake.ts'

/** Two people alone together, so nobody else gets in the way. */
function pair(g: Game, one: Partial<Traits>, two: Partial<Traits> = {}) {
  const p = g.w.people.nia!
  const other = g.w.people.joss!

  for (const [x, traits] of [
    [p, one],
    [other, two],
  ] as const) {
    Object.assign(x.traits, traits)
    x.place = 'pier'
    x.job = null
    x.doing = { what: 'idle', text: 'Waiting', since: g.w.time, until: g.w.time + 300 }
    x.relationships = {}
    x.waiting = []
  }

  return [p, other] as const
}

const NOTICES = { social: 0.9, ambition: 0.8, bold: 0.5 }

/** Dresses someone in the thing the other person likes most or least. */
function wearWhat(w: Wardrobe, p: Person, other: Person, best: boolean) {
  const pieces = Object.keys(CLOTHES.hat).flatMap((kind) =>
    (['red', 'grey', 'pink', 'black', 'white', 'yellow', 'brown', 'navy'] as const).map((colour) => ({
      slot: 'hat' as const,
      kind,
      colour,
    })),
  )

  const hat = pieces.sort((a, b) => w.taste(p, b) - w.taste(p, a)).at(best ? 0 : -1)!

  w.start(other, { hat })

  return hat
}

const about = (options: Option[]) => options.find((o) => o.act.do === 'talk' && o.act.about)

const deciding = (g: Game) => new Decisions(g.city, new Simulation(g.city))

describe('clothes', () => {
  it('gives everyone a look and something to wear from the start', () => {
    const g = makeGame()

    for (const p of g.city.living()) {
      expect(p.look).toBeTruthy()
      expect(NEEDED.every((slot) => p.wearing![slot])).toBe(true)
      expect(Object.values(p.wearing!).every((x) => p.wardrobe!.some((o) => samePiece(o, x)))).toBe(true)
      expect(p.wardrobe!.length).toBeGreaterThan(NEEDED.length + 3)
    }
  })
  it('sees people change their clothes, and only wear what they own', async () => {
    const g = makeGame()
    const seen = new Set<string>()

    for (let day = 0; day < 6; day++) {
      await play(g, 1)
      seen.add(JSON.stringify(g.w.people.raj!.wearing))

      for (const p of g.city.living())
        expect(Object.values(p.wearing!).every((x) => p.wardrobe!.some((o) => samePiece(o, x)))).toBe(true)
    }

    expect(seen.size).toBeGreaterThan(2)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
  it('puts people in something fit for work', () => {
    const g = makeGame()
    const w = new Wardrobe(g.city)

    w.dress(g.w.people.ada!, 'work')
    w.dress(g.w.people.tomas!, 'work')
    expect(g.w.people.ada!.wearing!.jacket!.kind).toBe('apron')
    expect(g.w.people.tomas!.wearing!.shoes!.kind).toBe('boots')
    w.dress(g.w.people.ada!, 'free')
    expect(g.w.people.ada!.wearing!.jacket?.kind).not.toBe('apron')
  })
  it('lets people spend their own money on clothes, and never what they don’t have', () => {
    const g = makeGame()
    const w = new Wardrobe(g.city)
    const p = g.w.people.raj!
    const before = g.city.moneyOf(p.id)
    const [coat] = Object.values(outfit({ jacket: 'coat red' }))

    expect(w.buy(p, coat!)).toBe(true)
    expect(g.city.moneyOf(p.id)).toBe(before - CLOTHES.jacket.coat.price)
    expect(p.wearing!.jacket).toMatchObject({ kind: 'coat', colour: 'red' })
    expect(w.offers(p)).toEqual([])
    expect(g.city.totalSupply()).toBe(g.w.supply)

    g.city.pay(p.id, 'city', g.city.moneyOf(p.id), 'everything')
    expect(w.buy(p, coat!)).toBe(false)
  })
})

describe('noticing what others wear', () => {
  it('depends on who’s looking', () => {
    const g = makeGame()
    const w = new Wardrobe(g.city)
    const [p, other] = pair(g, NOTICES)

    wearWhat(w, p, other, true)
    expect(w.remark(p, other)).toMatchObject({ view: 'admire' })

    Object.assign(p.traits, { social: 0.1, ambition: 0.2, bold: 0.3 })
    expect(w.remark(p, other)).toBeNull()
    expect(w.impression(p, other)).toBe(0)
  })
  it('turns into a tease or something worse, depending on how kind they are', () => {
    const g = makeGame()
    const w = new Wardrobe(g.city)
    const [p, other] = pair(g, { ...NOTICES, kind: 0.8 })

    wearWhat(w, p, other, false)
    expect(w.remark(p, other)).toMatchObject({ view: 'tease' })

    Object.assign(p.traits, { kind: 0.1, bold: 0.7 })
    wearWhat(w, p, other, false)
    expect(w.remark(p, other)).toMatchObject({ view: 'scorn' })
  })
  it('never has anyone be cruel to a child about their clothes', () => {
    const g = makeGame()
    const w = new Wardrobe(g.city)
    const [p] = pair(g, { ...NOTICES, kind: 0.1, bold: 0.9 })

    wearWhat(w, p, g.w.people.sami!, false)
    expect(w.remark(p, g.w.people.sami!)?.view).not.toBe('scorn')
  })
  it('brings people closer, gets an answer and makes a favourite', () => {
    const g = makeGame()
    const d = deciding(g)
    const w = new Wardrobe(g.city)
    const [p, other] = pair(g, NOTICES, { social: 0.8, ambition: 0.8 })
    const hat = wearWhat(w, p, other, true)
    const option = about(d.optionsFor(p, { type: 'free' }))!

    expect(option.label).toContain('Tell Joss you like the')
    expect(d.perform(p, { act: option.act, say: 'Nice hat.', thought: '' })).toBe(true)
    expect(other.relationships.nia!.closeness).toBeGreaterThan(3)
    expect(other.wardrobe!.find((o) => samePiece(o, hat))!.liked).toBe(2)
    expect(other.waiting[0]).toMatchObject({ type: 'spoken_to', by: 'nia', about: { view: 'admire' } })
    expect(other.memories.at(-1)!.text).toContain('noticed my')
    expect(about(d.optionsFor(p, { type: 'free' }))).toBeUndefined()
  })
  it('hurts, and puts timid people off wearing it again', () => {
    const g = makeGame()
    const d = deciding(g)
    const w = new Wardrobe(g.city)
    const [p, other] = pair(g, { ...NOTICES, kind: 0.1, bold: 0.7 }, { bold: 0.2, social: 0.3 })
    const hat = wearWhat(w, p, other, false)
    const option = about(d.optionsFor(p, { type: 'free' }))!

    d.perform(p, { act: option.act, say: '', thought: '' })
    expect(other.relationships.nia!.closeness).toBeLessThan(-5)
    expect(other.wardrobe!.find((o) => samePiece(o, hat))!.liked).toBeLessThan(0)
  })
})
