import { ASK_DAYS, PLAIN_LOOK, PLAIN_OUTFIT, sketch, toMarkdown, type NewLife, type TieAs } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Game } from '../src/models/game/game.ts'
import { Views } from '../src/views/views.ts'
import { purseOf, warm } from '../src/models/game/world.ts'
import { ME, makeGame } from './fake.ts'

const YOU = 'you'
const REAL_DAY = 24 * 60 * 60_000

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

/** ME watches over Tomas, and YOU over Ada. */
function two(mine = ['tomas'], yours = ['ada']) {
  const clock = { now: Date.UTC(2027, 0, 1) }
  const g = makeGame({}, { now: () => clock.now })

  for (const [handler, ids] of [
    [ME, mine],
    [YOU, yours],
  ] as const) {
    g.greet(handler)
    for (const id of ids) g.claim(handler, id)
  }

  for (const a of mine)
    for (const b of yours) {
      delete g.w.people[a]!.relationships[b]
      delete g.w.people[b]!.relationships[a]
    }

  return { g, clock }
}

const waiting = (g: Game, handler: string) => g.asks.seenBy(handler).find((a) => a.incoming && a.state === 'waiting')!

const answered = (g: Game, yes: boolean) => g.asks.answer(YOU, waiting(g, YOU).id, yes)

const label = (g: Game, a: string, b: string) => g.w.people[a]!.relationships[b]?.label

describe('asking about two people who live here', () => {
  it('changes nothing until the other handler says yes', () => {
    const { g } = two()

    g.ask(ME, 'tomas', 'ada', 'sibling')
    expect(label(g, 'tomas', 'ada')).toBeUndefined()
    expect(g.asks.seenBy(ME)).toMatchObject([{ incoming: false, word: 'brother', state: 'waiting' }])
    expect(waiting(g, YOU)).toMatchObject({ who: { id: 'tomas' }, with: { id: 'ada' }, word: 'brother' })

    answered(g, true)
    expect([label(g, 'tomas', 'ada'), label(g, 'ada', 'tomas')]).toEqual(['sister', 'brother'])
    expect(g.w.events.at(-1)!.title).toMatch(/find out they’re family/)
    expect(g.asks.seenBy(ME)).toMatchObject([{ state: 'yes' }])
    expect(g.asks.seenBy(YOU)).toEqual([])
  })
  it('gives older and younger family the right words', () => {
    const { g } = two()

    g.w.people.tomas!.born = g.w.people.ada!.born - 400 * 1440
    g.ask(ME, 'tomas', 'ada', 'parent')
    answered(g, true)
    expect([label(g, 'tomas', 'ada'), label(g, 'ada', 'tomas')]).toEqual(['daughter', 'dad'])
  })
  it('lets only the other handler answer, and only once', () => {
    const { g } = two()

    g.ask(ME, 'tomas', 'ada', 'friend')

    const { id } = waiting(g, YOU)

    for (const handler of [ME, 'someone']) expect(() => g.asks.answer(handler, id, true)).toThrow(/isn’t waiting/)

    answered(g, false)
    expect(() => g.asks.answer(YOU, id, true)).toThrow(/isn’t waiting/)
    expect(label(g, 'tomas', 'ada')).toBeUndefined()
  })
  it('makes someone wait a week after a no', () => {
    const { g, clock } = two()

    g.ask(ME, 'tomas', 'ada', 'friend')
    expect(() => g.ask(ME, 'tomas', 'ada', 'sibling')).toThrow(/already asked/)
    expect(() => g.ask(YOU, 'ada', 'tomas', 'friend')).toThrow(/already asked you/)
    answered(g, false)
    g.asks.dismiss(ME, g.asks.seenBy(ME)[0]!.id)
    expect(g.asks.seenBy(ME)).toEqual([])
    expect(() => g.ask(ME, 'tomas', 'ada', 'friend')).toThrow(/Give it a week/)
    clock.now += ASK_DAYS * REAL_DAY
    g.ask(ME, 'tomas', 'ada', 'friend')
  })
  it('closes questions nobody answers, and ones about people who have died', () => {
    const { g, clock } = two(['tomas', 'edda'])

    g.ask(ME, 'tomas', 'ada', 'friend')
    clock.now += ASK_DAYS * REAL_DAY
    g.asks.tidy()
    expect(g.asks.seenBy(ME)).toMatchObject([{ state: 'late' }])
    expect(waiting(g, YOU)).toBeUndefined()

    g.ask(ME, 'edda', 'ada', 'friend')
    g.w.people.edda!.alive = false
    g.asks.tidy()
    expect(waiting(g, YOU)).toBeUndefined()
  })
  it.each<[string, TieAs, (g: Game) => void, RegExp]>([
    ['partners', 'partner', () => {}, /Pick what/],
    ['a tie that doesn’t exist', 'boss' as TieAs, () => {}, /Pick what/],
    ['a parent who’s too young', 'parent', (g) => (g.w.people.tomas!.born = g.w.people.ada!.born), /too young/],
    ['people who have fallen out', 'friend', (g) => warm(g.w.people.ada!, 'tomas', -40), /fallen out/],
    ['a couple becoming family', 'sibling', (g) => setLabel(g, 'partner'), /already together/],
    ['a former couple becoming family', 'sibling', (g) => setLabel(g, 'ex'), /used to be a couple/],
    ['people who are family already', 'friend', (g) => setLabel(g, 'sister'), /already family/],
  ])('refuses %s', (_, as, before, problem) => {
    const { g } = two()

    before(g)
    expect(() => g.ask(ME, 'tomas', 'ada', as)).toThrow(problem)
  })
  it('only asks about your own character and another handler’s', () => {
    const { g } = two(['tomas', 'edda'])

    expect(() => g.ask(ME, 'ada', 'tomas', 'friend')).toThrow(/isn’t one of your/)
    expect(() => g.ask(ME, 'tomas', 'edda', 'friend')).toThrow(/nobody to ask/)
    expect(() => g.ask(ME, 'tomas', 'nia', 'friend')).toThrow(/nobody to ask/)
  })
  it('checks again when the answer comes, and tells the one who asked why it failed', () => {
    const { g } = two()

    g.ask(ME, 'tomas', 'ada', 'friend')
    warm(g.w.people.ada!, 'tomas', -40)
    expect(() => answered(g, true)).toThrow(/can’t happen any more/)
    expect(g.asks.seenBy(ME)).toMatchObject([{ state: 'yes', problem: expect.stringMatching(/fallen out/) }])
  })
  it('leaves it to a newly found relative whether to take in a child with nobody', () => {
    const { g } = two([])
    const child = g.create(ME, life({ name: 'Pip', age: 8 })).born!

    g.ask(ME, child.id, 'ada', 'niece')
    answered(g, true)
    expect(child.guardian).toBeNull()
    expect(g.w.people.ada!.waiting).toContainEqual({ type: 'orphan', child: child.id })
  })
})

describe('asking for someone new', () => {
  it('brings them in, then asks about the people they know', () => {
    const { g } = two()
    const { born } = g.create(ME, life({ ties: [{ id: 'ada', as: 'sibling' }, { id: 'tomas', as: 'friend' }] }))

    expect(label(g, born!.id, 'tomas')).toBe('friend')
    expect(label(g, born!.id, 'ada')).toBeUndefined()
    answered(g, true)
    expect(label(g, 'ada', born!.id)).toBe('sister')
  })
  it('keeps a child waiting to be born until their guardian’s handler agrees', () => {
    const { g } = two()
    const purse = g.city.balance(purseOf(ME))
    const trust = { amount: 300, clue: 'locket' as const, story: 'Hidden for a reason.' }
    const { born } = g.create(ME, life({ name: 'Pip', age: 1, guardian: { id: 'ada', as: 'parent' }, trust }))

    expect(born).toBeNull()
    expect(g.city.balance(purseOf(ME))).toBe(purse)
    expect(waiting(g, YOU)).toMatchObject({ who: { id: null, name: 'Pip', age: 1 }, word: 'daughter' })
    expect(JSON.stringify(g.asks.seenBy(YOU))).not.toMatch(/locket|Hidden|300/)

    answered(g, true)

    const pip = g.city.living().find((p) => p.name === 'Pip')!

    expect(pip).toMatchObject({ handler: ME, guardian: 'ada' })
    expect(pip.alone).toBeFalsy()
    expect(label(g, 'ada', pip.id)).toBe('daughter')
    expect(g.city.balance(purseOf(ME))).toBe(purse - 300)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
  it('hands the character back when the answer is no', () => {
    const { g } = two()

    g.create(ME, life({ name: 'Pip', age: 8, guardian: { id: 'ada', as: 'aunt' } }))

    const { id } = waiting(g, YOU)

    expect(() => g.asks.draft(ME, id)).toThrow()
    answered(g, false)
    expect(g.asks.draft(ME, id)).toMatchObject({ name: 'Pip', age: 8, guardian: null })
    expect(() => g.asks.draft(YOU, id)).toThrow()
  })
  it('says why when a child can’t come after all', () => {
    const { g } = two([])

    g.create(ME, life({ name: 'Pip', age: 8, guardian: { id: 'ada', as: 'aunt' } }))
    for (const id of ['tomas', 'edda', 'mei']) g.claim(ME, id)
    expect(() => answered(g, true)).toThrow(/can’t happen any more/)
    expect(g.asks.seenBy(ME)[0]!.problem).toMatch(/your plan lets you/i)
    expect(g.city.living().some((p) => p.name === 'Pip')).toBe(false)
  })
  it('keeps one handler’s questions away from everyone else', () => {
    const { g } = two()
    const views = new Views(g, g.cfg)

    g.ask(ME, 'tomas', 'ada', 'friend')
    expect(views.seenBy('someone', views.snapshot()).city.asks).toEqual([])
    expect(views.seenBy(YOU, views.snapshot()).city.asks).toHaveLength(1)
  })
})

const setLabel = (g: Game, word: string) => {
  warm(g.w.people.tomas!, 'ada', 20)
  g.w.people.tomas!.relationships.ada!.label = word
}
