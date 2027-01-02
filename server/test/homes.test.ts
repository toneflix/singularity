import { DAY, HOMES, SHARED_ROOM, YEAR, type NewLife } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { Game } from '../src/models/game/game.ts'
import type { Deal } from '../src/models/property/housing.ts'
import { Mind } from '../src/services/ai/mind.ts'
import { Views } from '../src/views/views.ts'
import { bankOf, cashOf, savingsOf } from '../src/models/game/world.ts'
import { ME, makeGame, play } from './fake.ts'

const sign = (g: Game, id: string, deal: Deal) =>
  g.decisions.perform(g.w.people[id]!, { act: { do: 'housing', deal }, say: '', thought: '' })

const homesOf = (g: Game) => g.simulation.homes

const home = (g: Game, id: string) => homesOf(g).deeds.find(id)!

/** Gives someone exactly this much, all in the bank. */
function purse(g: Game, id: string, amount: number) {
  for (const from of [bankOf(id), cashOf(id)]) g.city.transfer(from, 'city', g.city.balance(from), 'test')
  if (amount) g.city.transfer('handler', bankOf(id), amount, 'test')
}

/** Everyone who pays for a home lives in it, and nobody lives somewhere that doesn't exist. */
function expectTidy(g: Game) {
  for (const h of homesOf(g).all()) {
    if (h.user) expect(g.w.people[h.user]).toMatchObject({ alive: true, address: h.id, home: h.place })
    if (h.owner !== 'city') expect(g.w.people[h.owner]?.alive).toBe(true)
    if (h.kept) expect(h.owner).toBe('city')
  }

  for (const p of g.city.living()) if (p.address) expect(home(g, p.address)).toBeTruthy()

  expect(g.city.totalSupply()).toBe(g.w.supply)
}

describe('homes', () => {
  it('gives every household its own front door, in the part of town it already lived in', () => {
    const g = makeGame()
    const { ada, sami, edda, mei, iris } = g.w.people

    expect(ada!.address).toMatch(/^harbour_row/)
    expect(sami!.address).toBe(ada!.address)
    expect(mei!.address).toBe(iris!.address)
    expect(homesOf(g).of(edda!)).toMatchObject({ owner: 'edda', model: 'house' })
    expect(homesOf(g).rentOf(ada!)).toBe(HOMES.flat.rent)
    expect(homesOf(g).rentOf(edda!)).toBe(0)
    expectTidy(g)
  })

  it('moves worlds saved before homes existed along', async () => {
    const g = makeGame()

    await play(g, 2)
    delete g.w.homes
    for (const p of g.city.living()) delete p.address

    const again = new Game(g.city, g.cfg, g.ai)

    expect(homesOf(again).of(g.w.people.ada!)).toBeTruthy()
    expectTidy(again)
  })

  it('stays consistent for 150 days of buying, renting, dying and moving', async () => {
    const g = makeGame({}, {}, 3)

    for (let i = 0; i < 15; i++) {
      await play(g, 10)
      expectTidy(g)
    }

    expect(
      homesOf(g)
        .all()
        .some((h) => h.owner !== 'city' && h.owner !== 'edda'),
    ).toBe(true)
  }, 20_000)

  it('pays the rent to whoever owns the place', () => {
    const g = makeGame()

    purse(g, 'ada', 500)
    purse(g, 'tomas', 500)
    purse(g, 'edda', 1000)
    homesOf(g).rentDay()
    expect(g.city.moneyOf('ada')).toBe(500 - HOMES.flat.rent)
    expect(g.city.moneyOf('tomas')).toBe(500 - HOMES.flat.rent)

    const rents = g.city.living().filter((p) => p.home === 'harbour_row' && p.id !== 'edda' && homesOf(g).rentOf(p))

    expect(g.city.moneyOf('edda')).toBeGreaterThan(1000 + rents.length * HOMES.flat.rent - 250)
  })

  it('moves children along with whoever looks after them', () => {
    const g = makeGame()

    purse(g, 'ada', 3000)
    g.w.people.ada!.movedAt = undefined
    expect(sign(g, 'ada', { step: 'move', home: 'hill_flats-11', amount: HOMES.family.rent })).toBe(true)
    expect(g.w.people.sami).toMatchObject({ address: 'hill_flats-11', home: 'hill_flats' })
    expect(home(g, 'hill_flats-11').user).toBe('ada')
    expect(
      homesOf(g)
        .empty()
        .some((h) => h.name === '2 Harbour Row'),
    ).toBe(true)
    expectTidy(g)
  })
})

describe('buying a home', () => {
  const deal: Deal = { step: 'buy', home: 'mill_street-13', amount: HOMES.flat.price }

  it('takes the price once, hands over the keys, and ends the rent', () => {
    const g = makeGame()
    const city = g.city.balance('city')

    purse(g, 'joss', 2000)

    const before = g.city.balance('city')

    expect(city).toBeLessThanOrEqual(before)
    expect(sign(g, 'joss', deal)).toBe(true)
    expect(g.city.moneyOf('joss')).toBe(500)
    expect(g.city.balance('city')).toBe(before + HOMES.flat.price)
    expect(homesOf(g).rentOf(g.w.people.joss!)).toBe(0)
    expect(home(g, deal.home)).toMatchObject({ owner: 'joss', user: 'joss', asking: null })
    expect(sign(g, 'joss', deal)).toBe(false)
    expectTidy(g)
  })

  it('uses what they’ve put by for it', () => {
    const g = makeGame()
    const joss = g.w.people.joss!

    purse(g, 'joss', 1600)
    joss.aim = { kind: 'home', text: 'A front door of their own', target: 1500, since: 0, doneAt: null }
    g.city.transfer(bankOf('joss'), savingsOf('joss'), 1500, 'test')
    expect(sign(g, 'joss', deal)).toBe(true)
    expect(g.city.balance(savingsOf('joss'))).toBe(0)
    g.decisions.aims.daily()
    expect(joss.aim!.doneAt).not.toBeNull()
    expect(g.city.moneyOf('joss')).toBe(100)
  })

  it.each([
    ['too little money', 'nia', 900, deal],
    ['a child', 'sami', 5000, deal],
    ['a home the city keeps', 'nia', 5000, { step: 'buy', home: 'mill_street-7', amount: HOMES.studio.price }],
    ['a home that isn’t for sale', 'nia', 5000, { step: 'buy', home: 'harbour_row-8', amount: HOMES.flat.price }],
    ['a price nobody asked for', 'nia', 5000, { ...deal, amount: 1 }],
    ['somebody else’s living room', 'nia', 5000, { ...deal, home: 'mill_street-2' }],
    ['a home that doesn’t exist', 'nia', 5000, { ...deal, home: 'moon-1' }],
  ] as [string, string, number, Deal][])('refuses %s', (_, id, money, d) => {
    const g = makeGame()

    purse(g, id, money)
    expect(sign(g, id, d)).toBe(false)
    expect(g.city.moneyOf(id)).toBe(money)
    expectTidy(g)
  })

  it('keeps the tenant when somebody buys a home to rent out', () => {
    const g = makeGame()
    const tomas = g.w.people.tomas!
    const at = tomas.address!

    purse(g, 'raj', 5000)
    purse(g, 'tomas', 500)
    expect(sign(g, 'raj', { step: 'invest', home: at, amount: HOMES.flat.price })).toBe(true)
    expect(home(g, at)).toMatchObject({ owner: 'raj', user: 'tomas' })
    expect(tomas.relationships.raj!.label).toBe('landlord')

    const before = g.city.moneyOf('raj')

    homesOf(g).rentDay()
    expect(g.city.moneyOf('raj')).toBe(
      before + HOMES.flat.rent - Math.ceil(HOMES.flat.price * 0.01) - homesOf(g).rentOf(g.w.people.raj!),
    )
  })

  it('stops anyone buying more than four', () => {
    const g = makeGame()

    purse(g, 'raj', 20000)

    const sold = ['9', '10', '13', '14', '1'].map((n) =>
      sign(g, 'raj', { step: 'invest', home: `mill_street-${n}`, amount: home(g, `mill_street-${n}`).asking! }),
    )

    expect(sold).toEqual([true, true, true, true, false])
  })

  it('leaves homes to family or someone close, and otherwise to the city', () => {
    const g = makeGame()

    purse(g, 'ada', 2000)
    sign(g, 'ada', deal)
    g.simulation.die(g.w.people.ada!, 'illness')
    expect(home(g, deal.home).owner).toBe('sami')

    for (const p of g.city.living()) p.relationships = {}
    g.simulation.die(g.w.people.edda!, 'old age')
    expect(home(g, 'harbour_row-1')).toMatchObject({ owner: 'city', user: null, asking: HOMES.house.price })
  })
})

describe('landlords', () => {
  const at = (g: Game) => g.w.people.ada!.address!

  it('can’t put someone out until they’re three weeks behind', () => {
    const g = makeGame()
    const ada = g.w.people.ada!
    const deal: Deal = { step: 'evict', home: at(g), amount: 0 }

    ada.overdueRent = HOMES.flat.rent * 2
    expect(sign(g, 'edda', deal)).toBe(false)
    ada.overdueRent = HOMES.flat.rent * 3
    expect(sign(g, 'bram', deal)).toBe(false)
    expect(sign(g, 'edda', deal)).toBe(true)
    expect(ada).toMatchObject({ address: null, overdueRent: 0 })
    expect(g.w.people.sami!.address).toBeNull()
    expect(homesOf(g).rentOf(ada)).toBe(SHARED_ROOM)
    expect(g.w.debts).toContainEqual(expect.objectContaining({ from: 'ada', to: 'edda', amount: HOMES.flat.rent * 3 }))
    expectTidy(g)
  })

  it('can forgive what’s owed', () => {
    const g = makeGame()
    const ada = g.w.people.ada!
    const before = ada.relationships.edda!.closeness

    ada.overdueRent = 500
    expect(sign(g, 'edda', { step: 'let_off', home: at(g), amount: 500 })).toBe(true)
    expect(ada.overdueRent).toBe(0)
    expect(ada.relationships.edda!.closeness).toBeGreaterThan(before)
  })

  it('can only change the rent within the council’s limits', () => {
    const g = makeGame()
    const rent = (amount: number) => sign(g, 'edda', { step: 'set_rent', home: at(g), amount })

    expect([rent(1000), rent(1), rent(160)]).toEqual([false, false, true])
    expect(homesOf(g).rentOf(g.w.people.ada!)).toBe(160)
  })

  it('has to sell when the tax can’t be paid', () => {
    const g = makeGame()

    purse(g, 'edda', 0)
    homesOf(g).deeds.tax()
    expect(
      homesOf(g)
        .deeds.ownedBy('edda')
        .filter((h) => h.asking !== null),
    ).toHaveLength(1)
  })

  it('are patient when they’re the city and there are children', () => {
    const g = makeGame()
    const { iris, tomas } = g.w.people

    for (const p of [iris!, tomas!]) {
      purse(g, p.id, 0)
      p.overdueRent = HOMES.flat.rent * 5
    }

    homesOf(g).rentDay()
    expect(tomas!.address).toBeNull()
    expect(iris!.address).toBeTruthy()
  })
})

describe('who lives where', () => {
  it('uses a shared room when there’s nowhere else', () => {
    const g = makeGame()

    for (const h of homesOf(g).empty()) h.user = 'edda'

    const p = g.w.people.pell!

    homesOf(g).leave(p)
    for (const h of homesOf(g).empty()) h.user = 'edda'
    homesOf(g).settleIn(p)
    expect(homesOf(g).of(p)).toBeNull()
    expect(homesOf(g).rentOf(p)).toBe(SHARED_ROOM)
  })

  it('lets someone stay put when they turn 18, and pay nothing until they move out', () => {
    const g = makeGame()
    const mei = g.w.people.mei!

    mei.born = g.w.time - 18 * YEAR - DAY / 2
    mei.guardian = null
    expect(homesOf(g).of(mei)?.user).toBe('iris')
    expect(homesOf(g).rentOf(mei)).toBe(0)
  })

  it('takes in newcomers where the handler asked, if there’s room', () => {
    const g = makeGame()
    const views = new Views(g, g.cfg)
    const life = {
      home: 'harbour_row',
    } as Pick<NewLife, 'home'>
    const p = g.w.people.otis!

    homesOf(g).leave(p)
    p.home = life.home
    homesOf(g).settleIn(p)
    expect(homesOf(g).of(p)?.place).toBe('harbour_row')
    expect(views.detail(p, ME)).toMatchObject({ living: { landlord: { id: 'edda' }, owner: false } })
    expect(views.homes()).toHaveLength(homesOf(g).all().length)
  })

  it('tells the AI where someone lives', () => {
    const g = makeGame()
    const ask = new Mind(g.city, g.decisions).momentAsk(g.w.people.ada!, { type: 'free' }, [])

    expect(ask.user).toContain('You rent 2 Harbour Row, a flat, from Edda for 140 a week.')
  })
})
