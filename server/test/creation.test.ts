import {
  DAY,
  PLAIN_LOOK,
  PLAIN_OUTFIT,
  YEAR,
  abilities,
  fromMarkdown,
  sketch,
  toMarkdown,
  type NewLife,
} from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Game } from '../src/models/game/game.ts'
import { CHILDRENS_HOME } from '../src/models/game/sim.ts'
import { Sorry } from '../src/sorry.ts'
import { bankOf, cashOf, purseOf, trustOf } from '../src/models/game/world.ts'
import { ME, makeMine, play } from './fake.ts'

const life = (some: Partial<NewLife> = {}): NewLife => ({
  name: 'Zuri',
  surname: 'Bell',
  pronoun: 'she',
  age: 27,
  tribe: 'Tidekin',
  look: PLAIN_LOOK,
  outfit: PLAIN_OUTFIT,
  guardian: null,
  ties: [],
  preset: 'dreamer',
  markdown: toMarkdown('Zuri', { sections: sketch('dreamer', some.age ?? 27) }),
  home: 'mill_street',
  skills: [],
  bank: 0,
  cash: 0,
  trust: null,
  ...some,
})

const make = (g: Game, some: Partial<NewLife> = {}) => g.w.people[g.create(ME, life(some)).born!.id]!

describe('creating a character', () => {
  it('brings an adult in on the train, with money from the handler', () => {
    const g = makeMine([])
    const purse = g.city.balance(purseOf(ME))
    const p = make(g, { bank: 400, cash: 60, ties: [{ id: 'ada', as: 'sibling' }], skills: ['caring'] })

    expect(p).toMatchObject({ kind: 'character', place: 'station', tribe: 'Tidekin', skills: ['caring'] })
    expect(g.city.ageOf(p)).toBe(27)
    expect(p.alone).toBeFalsy()
    expect(p.relationships.ada!.label).toBe('sister')
    expect(g.w.people.ada!.relationships[p.id]!.label).toBe('sister')
    expect([bankOf(p.id), cashOf(p.id), purseOf(ME)].map((a) => g.city.balance(a))).toEqual([400, 60, purse - 460])
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
  it('keeps the PERSONALITY.MD the handler wrote', () => {
    const g = makeMine([])
    const markdown = '# Zuri\n\n## Core\n- I never lie.\n\n## Goals\n- Own a boat. (locked)\n'
    const { sections } = make(g, { markdown }).personality!

    expect(sections.core).toMatchObject([{ text: 'I never lie.', locked: true }])
    expect(sections.goals).toMatchObject([{ text: 'Own a boat.', locked: true }])
  })
  it('writes ready-made personalities that can be read back, even without a name', () => {
    for (const age of [1, 30])
      expect(fromMarkdown(toMarkdown('', { sections: sketch('loner', age) }))).not.toHaveProperty('error')
  })
  it.each<[string, Partial<NewLife>]>([
    ['a name that’s taken', { name: 'ada' }],
    ['a name with code in it', { name: '<b>' }],
    ['an impossible age', { age: 200 }],
    ['a muscular child', { age: 9, look: { ...PLAIN_LOOK, build: 'muscular' } }],
    ['no trousers', { outfit: { top: PLAIN_OUTFIT.top, shoes: PLAIN_OUTFIT.shoes } }],
    ['clothes that don’t exist', { outfit: { ...PLAIN_OUTFIT, hat: { slot: 'hat', kind: '../x', colour: 'red' } } }],
    ['a look that doesn’t exist', { look: { ...PLAIN_LOOK, hair: '../x' as never } }],
    ['money for a child', { age: 9, bank: 5 }],
    ['too much money', { bank: 4000, cash: 4000 }],
    ['money that isn’t whole', { bank: 1.5 }],
    ['a trust fund for an adult', { trust: { amount: 100, clue: 'locket', story: '' } }],
    ['a guardian for an adult', { guardian: { id: 'ada', as: 'parent' } }],
    ['a child as guardian', { age: 4, guardian: { id: 'mei', as: 'guardian' } }],
    ['a parent who’s too young', { age: 15, guardian: { id: 'nia', as: 'parent' } }],
    ['a partner under 18', { ties: [{ id: 'mei', as: 'partner' }] }],
    ['a partner for a teenager', { age: 17, ties: [{ id: 'joss', as: 'partner' }] }],
    ['a partner far too old', { age: 20, ties: [{ id: 'kofi', as: 'partner' }] }],
    [
      'the same person twice',
      {
        ties: [
          { id: 'ada', as: 'friend' },
          { id: 'ada', as: 'sibling' },
        ],
      },
    ],
    ['someone who isn’t here', { ties: [{ id: '__proto__', as: 'friend' }] }],
    ['a home that isn’t one', { home: 'clinic' }],
    ['an empty personality', { markdown: '' }],
  ])('refuses %s, and changes nothing', (_, some) => {
    const g = makeMine([])
    const before = JSON.stringify([Object.keys(g.w.people), g.w.accounts])

    expect(() => g.create(ME, life(some))).toThrow(Sorry)
    expect(JSON.stringify([Object.keys(g.w.people), g.w.accounts])).toBe(before)
  })
  it('stops when the city is full', () => {
    const g = makeMine([], { CHARACTER_LIMIT: '11' })

    make(g)
    expect(g.arrivals.room()).toBe(0)
    expect(() => g.create(ME, life({ name: 'Mira' }))).toThrow(/full/)
  })
  it('lets build, height and age decide what a body can do', () => {
    const lift = (build: 'slim' | 'muscular', age: number) => abilities({ build, height: 'average' }, age).lift

    expect([lift('slim', 30), lift('muscular', 30)]).toEqual([15, 70])
    expect(lift('muscular', 80)).toBeLessThan(70)
    expect(lift('slim', 1)).toBeLessThan(lift('slim', 10))
  })
})

describe('under 18', () => {
  const orphaned = (g: Game, age: number, some: Partial<NewLife> = {}) => make(g, { age, ...some })

  it('gives a baby with family a home, food and no decisions to make', async () => {
    const g = makeMine([])
    const p = make(g, { age: 0, guardian: { id: 'ada', as: 'parent' } })

    await play(g, 6)
    expect(p).toMatchObject({ alive: true, guardian: 'ada', home: 'harbour_row', thought: '' })
    expect(p.health).toBeGreaterThan(60)
    expect(p.relationships.ada!.label).toBe('mum')
  })
  it('lets a baby die after three days if nobody stops', async () => {
    const g = makeMine([])
    const p = orphaned(g, 0, { trust: { amount: 500, clue: 'letter', story: '' } })

    for (const o of g.city.living()) if (o !== p) p.alone!.asked.push(o.id)

    await play(g, 2.9)
    expect(p.alive).toBe(true)
    await play(g, 0.2)
    expect(p.alive).toBe(false)
    expect(g.city.balance(trustOf(p.id))).toBe(0)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
  it('usually ends with someone stopping, but not always', async () => {
    const ends = await Promise.all(
      Array.from({ length: 40 }, async (_, i) => {
        const g = makeMine([], {}, {}, i + 1)
        const p = orphaned(g, 0)

        await play(g, 3.1)

        return p.alive
      }),
    )

    const saved = ends.filter(Boolean).length

    expect(saved).toBeGreaterThan(20)
    expect(saved).toBeLessThan(40)
  }, 20000)
  it('doesn’t let a handler reach a baby', () => {
    const g = makeMine([])
    const p = orphaned(g, 1)

    expect(() => g.whisper(ME, p.id, 'hello')).toThrow(/too little/)
    expect(() => g.gift(ME, p.id, 10)).toThrow(/too young/)
  })
  it('leaves a child to find help, and stops counting once they have it', async () => {
    const g = makeMine([], {}, {}, 4)
    const p = orphaned(g, 8)

    expect(p).toMatchObject({ home: 'station', alone: { asked: [] } })
    await play(g, 20)
    if (p.alive) expect(p.guardian === CHILDRENS_HOME || !!g.w.people[p.guardian ?? '']).toBe(true)
    expect(p.alone).toBeFalsy()
  })
  it('lets a teenager work after school and pay for a room', async () => {
    const g = makeMine([], {}, {}, 2)
    const p = orphaned(g, 14)

    for (const o of g.city.living()) p.alone!.asked.push(o.id)

    await play(g, 14)
    expect(p.alive).toBe(true)
    if (p.alone) expect(p.job).toBe('helper')
  })
  it('opens a trust fund at 18, whether or not anyone found it', async () => {
    const g = makeMine([])
    const p = make(g, {
      age: 0,
      guardian: { id: 'edda', as: 'grandparent' },
      trust: { amount: 700, clue: 'locket', story: 'She was hidden for a reason.' },
    })

    p.born = g.w.time - 18 * YEAR + DAY / 2
    await play(g, 2)
    expect(p.trust).toBeNull()
    expect(p.memories.some((m) => /700 handsels/.test(m.text))).toBe(true)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
})

describe('a life worth following', () => {
  it('gives newcomers something to want, and leaves babies out of trouble', async () => {
    const g = makeMine([], {}, {}, 9)
    const grown = make(g, { name: 'Wren', age: 30, guardian: null })
    const baby = make(g, { name: 'Pip', age: 0, guardian: { id: 'ada', as: 'guardian' }, skills: [] })

    await play(g, 15)
    expect(grown.aim).toBeTruthy()
    expect(baby.aim).toBeUndefined()
    expect(baby.waiting).toEqual([])
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
})
