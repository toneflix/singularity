import { PLAIN_LOOK, PLAIN_OUTFIT, sketch, toMarkdown, type NewLife } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { Guard } from '../src/models/accounts/guard.ts'
import { purseOf, warm } from '../src/models/game/world.ts'
import { Views } from '../src/views/views.ts'
import { ME, makeGame, makeMine } from './fake.ts'

const YOU = 'you'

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
  markdown: toMarkdown('Zuri', { sections: sketch('dreamer', 27) }),
  home: 'mill_street',
  skills: [],
  bank: 0,
  cash: 0,
  trust: null,
  ...some,
})

describe('two handlers in one world', () => {
  it('gives each their own purse, once, from the shared pot', () => {
    const g = makeGame()

    g.greet(ME)
    g.greet(ME)
    g.greet(YOU)
    expect([purseOf(ME), purseOf(YOU), 'handler'].map((a) => g.city.balance(a))).toEqual([5000, 5000, 40000])

    for (let i = 0; i < 9; i++) g.greet(`h${i}`)

    expect(g.city.balance(purseOf('h8'))).toBe(0)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
  it('lets only a character’s own handler reach them', () => {
    const g = makeMine(['ada'])
    const md = toMarkdown('Ada', g.w.people.ada!.personality!)

    g.greet(YOU)

    for (const reach of [
      () => g.whisper(YOU, 'ada', 'hello'),
      () => g.gift(YOU, 'ada', 10),
      () => g.editPersonality(YOU, 'ada', md),
      () => g.undo(YOU, 'ada', 1),
    ])
      expect(reach).toThrow(/isn’t one of your/)

    expect(() => g.claim(YOU, 'ada')).toThrow(/Someone else/)
    expect(() => g.claim(YOU, 'bram')).toThrow(/isn’t someone/)
  })
  it('limits how many someone can watch over, until one of them dies', () => {
    const g = makeMine(['ada', 'tomas', 'edda'])

    expect(() => g.claim(ME, 'mei')).toThrow(/your plan lets you/i)
    expect(() => g.create(ME, life())).toThrow(/your plan lets you/i)
    g.w.people.edda!.alive = false
    g.claim(ME, 'mei')
  })
  it('keeps what’s private to a character’s own handler', () => {
    const g = makeMine(['ada'])
    const views = new Views(g, g.cfg)
    const ada = g.w.people.ada!

    g.greet(YOU)
    g.city.remember(ada, 'Something only Ada knows', 9, ['tomas'])
    ada.overdueRent = 70

    const [mine, theirs] = [views.detail(ada, ME), views.detail(ada, YOU)]

    expect(mine).toMatchObject({ yours: true, bank: g.city.balance('bank:ada'), living: { overdue: 70 } })
    expect(JSON.stringify(mine)).toContain('Something only Ada knows')
    expect(theirs).toMatchObject({
      yours: false,
      bank: 0,
      cash: 0,
      memories: [],
      personality: null,
      secrets: [],
      spirits: null,
    })
    expect(theirs.living).toEqual({ ...mine.living, overdue: 0 })
    expect(JSON.stringify(theirs)).not.toContain('Something only Ada knows')
  })
  it('keeps another handler’s business out of Brewing', () => {
    const g = makeMine(['ada', 'tomas'])
    const about = (handler: string) => g.unfinished.seenBy(handler).filter((b) => b.id === 'feud-ada-tomas')

    warm(g.w.people.ada!, 'tomas', -200)
    warm(g.w.people.tomas!, 'ada', -200)
    expect(about(ME)).toHaveLength(1)
    expect(about(YOU)).toHaveLength(0)
  })
})

describe('the guard', () => {
  it('runs out of tries, and starts again after ten minutes', () => {
    const guard = new Guard()

    expect([1, 2, 3].map(() => guard.take('a', 2, 0))).toEqual([true, true, false])
    expect(guard.take('b', 2, 0)).toBe(true)
    expect(guard.take('a', 2, 600_001)).toBe(true)
  })
})
