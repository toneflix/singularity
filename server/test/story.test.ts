import { describe, expect, it, vi } from 'vitest'
import { Mind } from '../src/services/ai/mind.ts'
import { Decisions, type Act } from '../src/models/story/moments.ts'
import { newCity } from '../src/models/game/seed.ts'
import { Simulation } from '../src/models/game/sim.ts'
import { bankOf, cashOf, savingsOf, type DilemmaTrigger, type Person } from '../src/models/game/world.ts'
import { Views } from '../src/views/views.ts'
import { CLOUD, ME, makeGame, makeMine, play, reply } from './fake.ts'

function setUp() {
  const city = newCity('t')
  const decisions = new Decisions(city, new Simulation(city))
  const w = city.state
  const secretOf = (id: string) => decisions.secrets.live().find((s) => s.owner === id)!
  const answer = (p: Person, key: string) => {
    const dilemma = p.waiting.shift() as DilemmaTrigger

    return decisions.perform(p, { act: { do: 'face', dilemma, answer: key }, say: '', thought: '' })
  }

  for (const p of city.living())
    Object.assign(p, { place: 'square', doing: { what: 'idle', text: '', since: 0, until: 1e9 } })

  return { city, decisions, w, secretOf, answer, people: w.people as Record<string, Person> }
}

describe('secrets', () => {
  it('spread from one person to the next, and hurt who they’re about', () => {
    const { city, decisions, people, secretOf, answer } = setUp()
    const { raj, mei, iris } = people
    const s = secretOf('iris')

    decisions.secrets.learn(raj!, s)
    expect(answer(raj!, 'tell')).toBe(true)
    expect(s.knownBy).toEqual(['raj', 'mei'])

    const before = mei!.relationships.iris!.closeness

    expect(answer(mei!, 'confront')).toBe(true)
    expect(mei!.relationships.iris!).toMatchObject({ mark: 'lied_to' })
    expect(mei!.relationships.iris!.closeness).toBeLessThan(before)
    expect(answer(iris!, 'admit')).toBe(true)
    expect(s.settled).toBe(true)
    expect(city.state.events.at(-1)).toMatchObject({ title: 'Iris owns up', because: s.theirs })
  })
  it('makes someone pay back what they took when they’re reported', () => {
    const { city, decisions, people, secretOf, answer, w } = setUp()
    const before = city.moneyOf('raj')

    decisions.secrets.learn(people.joss!, secretOf('raj'))
    expect(answer(people.joss!, 'report')).toBe(true)
    expect(city.moneyOf('raj')).toBe(before - 300)
    expect(city.totalSupply()).toBe(w.supply)
  })
  it('only lets people give an answer they were offered', () => {
    const { decisions, people, secretOf, answer } = setUp()

    decisions.secrets.learn(people.sami!, secretOf('raj'))
    expect(answer(people.sami!, 'squeeze')).toBe(false)
  })
  it('only tells the AI what that person knows', () => {
    const { city, decisions, people, secretOf } = setUp()
    const ask = (p: Person) => new Mind(city, decisions).momentAsk(p, { type: 'free' }, []).user

    expect(ask(people.sami!)).not.toContain('letters')
    expect(ask(people.vera!.kind === 'npc' ? people.ada! : people.vera!)).toContain('he still writes')
    decisions.secrets.learn(people.kofi!, secretOf('ada'))
    expect(ask(people.kofi!)).toContain('Ada’s been hiding his letters')
  })
})

describe('aims', () => {
  it('saves up, then spends it, without making or losing a handsel', () => {
    const { city, decisions, people, w } = setUp()
    const ada = people.ada!

    city.transfer('handler', bankOf('ada'), 4000, 'test')
    expect(decisions.perform(ada, { act: { do: 'put_aside', amount: 1200 }, say: '', thought: '' })).toBe(true)
    expect(decisions.aims.glance(ada)).toMatchObject({ progress: 1, done: false })
    decisions.aims.daily()
    expect(decisions.aims.glance(ada)).toMatchObject({ done: true })
    expect(city.balance(savingsOf('ada'))).toBe(0)
    expect(city.totalSupply()).toBe(w.supply)
  })
  it('leaves savings to the family', () => {
    const { city, w, people } = setUp()

    city.transfer(bankOf('ada'), savingsOf('ada'), 200, 'test')

    const all = city.moneyOf('ada') + 200

    new Simulation(city).die(people.ada!, 'illness')
    expect(city.balance(bankOf('sami'))).toBe(all)
    expect(city.totalSupply()).toBe(w.supply)
  })
})

describe('hard choices', () => {
  it('lets someone keep a purse, and remembers that they did', () => {
    const { city, decisions, people, answer } = setUp()
    const nia = people.nia!

    city.transfer(bankOf('raj'), cashOf('nia'), 90, 'a lost purse')
    nia.waiting.push({ type: 'dilemma', name: 'purse', by: 'raj', amount: 90 })
    expect(answer(nia, 'keep')).toBe(true)
    expect(decisions.secrets.ownedBy(nia).at(-1)).toMatchObject({ sort: 'crime', hurts: ['raj'] })
  })
  it('never asks a child to jump into the sea', () => {
    const { decisions, people } = setUp()
    const keys = (id: string) =>
      decisions
        .optionsFor(people[id]!, { type: 'dilemma', name: 'rescue', by: 'tomas' })
        .map((o) => (o.act as Extract<Act, { do: 'face' }>).answer)

    expect(keys('sami')).not.toContain('jump')
    expect(keys('nia')).toContain('jump')
  })
  it('lets the AI answer a hard choice', async () => {
    const fetcher = vi.fn(async (_: unknown, init?: RequestInit) => {
      const user = JSON.parse(String(init!.body)).messages[1].content as string
      const letter = /^([A-Z])\. Freeze$/m.exec(user)?.[1]

      return reply(JSON.stringify({ choice: letter ?? 'A', say: '', thought: '' }))
    }) as unknown as typeof fetch
    const g = makeGame(CLOUD, { fetcher, now: () => Date.UTC(2027, 0, 5, 12) })
    const nia = g.w.people.nia!

    Object.assign(nia, { place: 'docks', doing: { what: 'idle', text: '', since: 0, until: 1e9 }, nextMoment: 0 })
    nia.waiting = [{ type: 'dilemma', name: 'rescue', by: 'tomas' }]
    g.advance(5)
    await g.settle()
    expect(g.w.events.some((e) => e.title === 'Nia freezes while Tomas goes under')).toBe(true)
  })
})

describe('a city worth watching', () => {
  it('keeps giving people things to face, and moves worlds saved before secrets existed along', async () => {
    const g = makeGame({}, {}, 11)

    await play(g, 20)

    const titles = new Set(g.w.events.filter((e) => e.weight >= 4).map((e) => e.title))

    expect(titles.size).toBeGreaterThan(20)
    expect(g.w.surprises!.length).toBe(3)

    const old = newCity('old')

    expect(old.state.secrets).toBeUndefined()
    new Decisions(old, new Simulation(old))
    expect(old.state.secrets!.length).toBeGreaterThan(5)
  })
  it('shows a handler what their own people hide, and never an NPC’s secret', () => {
    const g = makeMine(['ada'])
    const views = new Views(g, g.cfg)

    expect(views.detail(g.w.people.ada!, ME).secrets[0]).toMatchObject({ knownBy: [], out: false })
    expect(views.detail(g.w.people.bram!, ME).secrets).toEqual([])
    expect(JSON.stringify(views.seenBy(ME, views.snapshot()).crowd.people)).not.toContain('letters')
  })
})
