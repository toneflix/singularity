import { CITY_OWNER, DAY, FURNITURE, ROOMS, SHELLS, areaOf, fits, type FurnitureId, type Thing } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Errand } from '../src/models/property/furnishing.ts'
import { Game } from '../src/models/game/game.ts'
import { Views } from '../src/views/views.ts'
import { bankOf, cashOf } from '../src/models/game/world.ts'
import { ME, makeGame, makeMine, play } from './fake.ts'

const person = (g: Game, id: string) => g.w.people[id]!

const things = (g: Game) => g.simulation.homes.things

const own = (g: Game, id: string, kind: FurnitureId) => things(g).ownedBy(id).find((t) => t.kind === kind)!

const run = (g: Game, id: string, errand: Errand) =>
  g.decisions.perform(person(g, id), { act: { do: 'furnish', errand }, say: '', thought: '' })

/** Gives someone exactly this much, all in the bank. */
function purse(g: Game, id: string, amount: number) {
  for (const from of [bankOf(id), cashOf(id)]) g.city.transfer(from, 'city', g.city.balance(from), 'test')
  if (amount) g.city.transfer('handler', bankOf(id), amount, 'test')
}

function atHome(g: Game, ...ids: string[]) {
  for (const id of ids) g.simulation.start(person(g, id), 'idle', 'At home', person(g, id).home, 600)
}

/** Everything has one living owner, and nothing stands inside anything else. */
function expectTidy(g: Game) {
  const ids = things(g).all().map((t) => t.id)

  expect(new Set(ids).size).toBe(ids.length)
  expect(things(g).stall().length).toBeLessThanOrEqual(12)

  for (const t of things(g).all()) {
    if (t.owner === CITY_OWNER) {
      expect(t.spot).toBeNull()
      continue
    }

    const p = person(g, t.owner)

    expect(p?.alive).toBe(true)
    if (t.spot) expect(things(g).canStand(p, t, t.spot)).toBe(true)
  }

  expect(g.city.totalSupply()).toBe(g.w.supply)
}

describe('where things can go', () => {
  const sofa = (x: number, y: number, turn: 0 | 1 | 2 | 3 = 0) => fits('flat', [], 'sofa', { room: 0, x, y, turn })

  it('keeps things inside the room, off the kitchen units and away from the door', () => {
    expect(sofa(4, 0)).toBe(true)
    expect(sofa(3, 0)).toBe(false)
    expect(sofa(5, 0)).toBe(false)
    expect(sofa(7, 5)).toBe(false)
    expect(sofa(8, 4, 1)).toBe(true)
    expect(sofa(9, 4, 1)).toBe(false)
    expect(sofa(0.5, 2)).toBe(false)
  })

  it('lets furniture stand on a rug, but not on other furniture', () => {
    const rug = { kind: 'rug', spot: { room: 0, x: 2, y: 2, turn: 0 } } as const
    const table = { kind: 'table', spot: { room: 0, x: 3, y: 3, turn: 0 } } as const

    expect(fits('flat', [rug], 'table', table.spot)).toBe(true)
    expect(fits('flat', [rug, table], 'chair', { room: 0, x: 4, y: 4, turn: 0 })).toBe(false)
    expect(fits('flat', [table], 'chair', { room: 1, x: 4, y: 4, turn: 0 })).toBe(true)
  })

  it('hangs pictures on walls, never over the window or behind something tall', () => {
    const spot = { room: 1, x: 2, y: 0, turn: 0 } as const

    expect(fits('flat', [], 'picture', spot)).toBe(true)
    expect(fits('flat', [], 'picture', { ...spot, y: 3 })).toBe(false)
    expect(fits('flat', [], 'picture', { room: 1, x: 0, y: 3, turn: 1 })).toBe(false)
    expect(fits('flat', [{ kind: 'bookshelf', spot }], 'picture', spot)).toBe(false)
    expect(fits('flat', [{ kind: 'bed', spot }], 'picture', spot)).toBe(true)
  })

  it('has every room it mentions', () => {
    for (const { rooms, size } of Object.values(FURNITURE))
      for (const r of rooms) expect(SHELLS[r].w * SHELLS[r].d).toBeGreaterThan(size[0] * size[1])
    for (const list of Object.values(ROOMS)) expect(list.length).toBeGreaterThan(0)
  })
})

describe('belongings', () => {
  it('gives everyone a few things of their own, and a bed each', () => {
    const g = makeGame()

    for (const p of g.city.living()) {
      expect(things(g).ownedBy(p.id).length).toBeGreaterThan(0)
      expect(things(g).hasBed(p)).toBe(true)
    }
    expect(own(g, 'edda', 'piano').spot).toBeTruthy()
    expectTidy(g)
  })

  it('gives them to people in worlds saved before furniture existed, once', () => {
    const g = makeGame()

    delete g.w.things
    for (const p of g.city.living()) delete p.furnished

    const again = new Game(g.city, g.cfg, g.ai)
    const count = things(again).all().length

    expect(count).toBeGreaterThan(20)
    expect(things(new Game(g.city, g.cfg, g.ai)).all().length).toBe(count)
  })

  it('puts beds in bedrooms and keeps the door clear', () => {
    const g = makeGame()
    const bed = own(g, 'raj', 'double_bed')

    expect(ROOMS[things(g).model(person(g, 'raj'))!][bed.spot!.room]!.kind).not.toBe('kitchen')
    expect(own(g, 'ada', 'bed').spot!.room).toBe(1)
  })

  it('comes along when someone moves, and gets packed when they lose their home', () => {
    const g = makeGame()
    const { homes } = g.simulation
    const ada = person(g, 'ada')
    const before = things(g).ownedBy('ada').length

    homes.moveIn(ada, homes.deeds.find('hill_flats-11')!)
    expect(things(g).ownedBy('ada').length).toBe(before)
    expect(own(g, 'ada', 'sofa').spot).toBeTruthy()
    expect(own(g, 'sami', 'teddy').spot).toBeTruthy()
    expectTidy(g)

    homes.lodge(ada)
    expect(things(g).ownedBy('ada').every((t) => !t.spot)).toBe(true)
    expect(things(g).ownedBy('sami').every((t) => !t.spot)).toBe(true)
    expect(things(g).describe(ada)).toContain('Still packed away')
  })

  it('goes to whoever inherits it, who remembers where it came from', () => {
    const g = makeGame()

    g.simulation.die(person(g, 'ada'), 'illness')
    expect(own(g, 'sami', 'sofa').from).toEqual({ id: 'ada', name: 'Ada' })
    expect(things(g).ownedBy('ada')).toEqual([])
    expectTidy(g)
  })

  it('goes to the second-hand stall when there’s nobody', () => {
    const g = makeGame()
    const joss = person(g, 'joss')

    for (const p of g.city.living()) delete p.relationships.joss
    g.simulation.die(joss, 'illness')
    expect(things(g).stall().map((t) => t.kind)).toContain('radio')
    expectTidy(g)
  })

  it('makes a home better to sleep and sit around in', () => {
    const g = makeGame()
    const ada = person(g, 'ada')
    const night = () => {
      g.simulation.start(ada, 'sleep', 'Fast asleep', ada.home, 600)
      ada.needs.rest = 20
      g.advance(240)

      return ada.needs.rest
    }

    const rested = night()

    g.w.things = []
    expect(things(g).hasBed(ada)).toBe(false)
    expect(night()).toBeLessThan(rested)
  })
})

describe('what people do with their things', () => {
  it('pays once for something new and puts it in the room', () => {
    const g = makeGame()

    purse(g, 'joss', 500)

    const before = g.city.balance('city')
    const errand: Errand = { step: 'buy', kind: 'armchair', colour: 'teal', price: 110, used: null }

    expect(run(g, 'joss', { ...errand, price: 1 })).toBe(false)
    expect(run(g, 'joss', errand)).toBe(true)
    expect(g.city.moneyOf('joss')).toBe(390)
    expect(g.city.balance('city')).toBe(before + 110)
    expect(own(g, 'joss', 'armchair').spot).toBeTruthy()
    purse(g, 'joss', 50)
    expect(run(g, 'joss', errand)).toBe(false)
    expectTidy(g)
  })

  it('sells to the stall, where somebody else can buy it', () => {
    const g = makeGame()
    const radio = own(g, 'joss', 'radio')

    expect(run(g, 'joss', { step: 'sell', thing: radio.id, amount: 999 })).toBe(false)
    expect(run(g, 'joss', { step: 'sell', thing: radio.id, amount: 18 })).toBe(true)
    expect(run(g, 'joss', { step: 'sell', thing: radio.id, amount: 18 })).toBe(false)

    const used: Errand = { step: 'buy', kind: 'radio', colour: radio.colour, price: 27, used: radio.id }

    expect(run(g, 'ada', used)).toBe(true)
    expect(radio.owner).toBe('ada')
    expect(run(g, 'mei', used)).toBe(false)
    expectTidy(g)
  })

  it('moves something they own to another spot, and only at home', () => {
    const g = makeGame()
    const sofa = own(g, 'ada', 'chair')
    const spot = things(g).place(person(g, 'ada'), sofa, sofa.spot!)!
    const errand: Errand = { step: 'move', thing: sofa.id, spot, helper: null }

    g.simulation.start(person(g, 'ada'), 'idle', 'Out', 'pier', 60)
    expect(run(g, 'ada', errand)).toBe(false)
    atHome(g, 'ada', 'tomas')
    expect(run(g, 'tomas', errand)).toBe(false)
    expect(run(g, 'ada', { ...errand, spot: { room: 0, x: 0, y: 0, turn: 0 } })).toBe(false)
    expect(run(g, 'ada', errand)).toBe(true)
    expect(sofa.spot).toEqual(spot)
    expectTidy(g)
  })

  it('needs a friend to shift something heavy', () => {
    const g = makeGame()
    const edda = person(g, 'edda')
    const piano = own(g, 'edda', 'piano')
    const offered = () => {
      const labels: string[] = []

      edda.lastRearranged = -99 * DAY
      for (let i = 0; i < 60; i++) g.decisions.furnishing.options(edda, (_, label) => labels.push(label))

      return labels.filter((l) => l.includes('piano'))
    }

    atHome(g, 'edda')
    for (const p of g.city.living()) if (p !== edda) g.simulation.start(p, 'idle', 'Out', 'pier', 600)
    expect(offered()).toEqual([])
    expect(run(g, 'edda', { step: 'move', thing: piano.id, spot: things(g).place(edda, piano, piano.spot!)!, helper: null })).toBe(false)

    for (const id of ['tomas', 'nia', 'ada']) {
      const p = person(g, id)

      p.look = { ...p.look!, build: 'muscular' }
      edda.relationships[id] = { id, label: 'friend', closeness: 50, note: '' }
      g.simulation.start(p, 'visit', 'Visiting', edda.home, 600)
    }
    expect(offered().every((l) => l.endsWith('’s help'))).toBe(true)
    expect(offered().length).toBeGreaterThan(0)
  })

  it('gives something to a friend, who keeps it', () => {
    const g = makeGame()
    const { ada, kofi } = g.w.people

    atHome(g, 'kofi')
    g.simulation.start(ada!, 'visit', 'Visiting', kofi!.home, 60)
    ada!.relationships.kofi = { id: 'kofi', label: 'friend', closeness: 50, note: '' }

    expect(g.decisions.furnishing.present(ada!, kofi!)).toBeNull()
    for (const x of things(g).ownedBy('ada')) x.since = -99 * DAY

    const t = g.decisions.furnishing.present(ada!, kofi!)!

    expect(t.kind).toBe('picture')
    expect(
      g.decisions.perform(ada!, { act: { do: 'give_thing', to: 'kofi', thing: t.id }, say: 'Here.', thought: '' }),
    ).toBe(true)
    expect(t).toMatchObject({ owner: 'kofi', from: { name: 'Ada' } })
    expect(g.decisions.furnishing.present(ada!, kofi!)).toBeNull()
    expectTidy(g)
  })

  it('leads to buying and moving things in ordinary life, and stays tidy', async () => {
    const g = makeGame({}, {}, 5)
    const titles = new Set<string>()
    const spy = g.city.tell.bind(g.city)
    const before = new Map(things(g).all().map((t): [number, Thing] => [t.id, structuredClone(t)]))

    g.city.tell = (...args) => {
      titles.add(args[2])

      return spy(...args)
    }

    for (let i = 0; i < 4; i++) {
      await play(g, 10)
      expectTidy(g)
    }

    expect(things(g).all().some((t) => !before.has(t.id))).toBe(true)
    expect([...titles].some((t) => / moves? the /.test(t))).toBe(true)
  })
})

it('shows a home and what’s in it only to the handler of someone who lives there', () => {
  const g = makeMine(['ada'])
  const views = new Views(g, g.cfg)
  const mine = views.detail(person(g, 'ada'), ME).belongings

  expect(mine.map((t) => t.owner)).toEqual(expect.arrayContaining(['Ada', 'Sami']))
  expect(mine.every((t) => t.spot && areaOf(t.kind, t.spot).w > 0)).toBe(true)
  expect(views.detail(person(g, 'edda'), ME).belongings).toEqual([])
})
