import { DAY, HOUR, makeOf, type Vehicle, type VehicleModelId } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Ride } from '../src/models/property/garage.ts'
import { Game } from '../src/models/game/game.ts'
import { Mind } from '../src/services/ai/mind.ts'
import { Views } from '../src/views/views.ts'
import { bankOf, cashOf, purseOf, savingsOf } from '../src/models/game/world.ts'
import { ME, makeGame, makeMine, play } from './fake.ts'

const garage = (g: Game) => g.simulation.vehicles

const choose = (g: Game, id: string, ride: Ride) =>
  g.decisions.perform(g.w.people[id]!, { act: { do: 'ride', ride }, say: '', thought: '' })

/** One on the showroom floor, or one to hire. */
const find = (g: Game, model: VehicleModelId, hire = false) =>
  garage(g)
    .all()
    .find((v) => v.model === model && (hire ? garage(g).isFree(v) : v.asking !== null))!

const buy = (g: Game, id: string, v: Vehicle) => choose(g, id, { step: 'buy', vehicle: v.id, amount: v.asking! })

/** Gives someone exactly this much, all in the bank. */
function purse(g: Game, id: string, amount: number) {
  for (const from of [bankOf(id), cashOf(id)]) g.city.transfer(from, 'city', g.city.balance(from), 'test')
  if (amount) g.city.transfer('handler', bankOf(id), amount, 'test')
}

/** Settles the weather, so a trip costs the same every time. */
const dry = (g: Game) => Object.defineProperty(g.simulation.weather, 'now', { value: { sky: 'clear', temperature: 18 } })

const wet = (g: Game) => Object.defineProperty(g.simulation.weather, 'now', { value: { sky: 'rain', temperature: 12 } })

/** Everything is owned and used by people who are alive and old enough. */
function expectTidy(g: Game) {
  for (const v of garage(g).all()) {
    if (v.owner !== 'city') expect(g.w.people[v.owner]?.alive).toBe(true)
    if (v.kept) expect(v).toMatchObject({ owner: 'city', asking: null })
    if (v.until !== null) expect(v.user).toBeTruthy()

    if (v.user) {
      expect(g.w.people[v.user]?.alive).toBe(true)
      expect(garage(g).oldEnough(g.w.people[v.user]!, v)).toBe(true)
    }
  }

  expect(g.city.totalSupply()).toBe(g.w.supply)
}

describe('vehicles', () => {
  it('stays consistent for 150 days of hiring, buying, crashing and dying', async () => {
    const g = makeGame({}, {}, 3)

    for (let i = 0; i < 15; i++) {
      await play(g, 10)
      expectTidy(g)
    }

    expect(
      garage(g)
        .all()
        .some((v) => v.owner !== 'city'),
    ).toBe(true)
  }, 20000)

  it('opens a showroom in worlds saved before there was one, and finds people to run it', async () => {
    const g = makeGame()

    delete g.w.vehicles
    for (const id of ['dez', 'cleo']) delete g.w.people[id]

    const again = new Game(g.city, g.cfg, g.ai)

    expect(find(again, 'motorboat')).toBeTruthy()
    await play(again, 5)
    expect(again.city.living().map((p) => p.job)).toEqual(expect.arrayContaining(['taxi', 'seller']))
  })
})

describe('buying', () => {
  it('takes the price once and hands over the keys', () => {
    const g = makeGame()
    const v = find(g, 'scooter')

    purse(g, 'joss', 1000)

    const before = g.city.balance('city')

    expect(buy(g, 'joss', v)).toBe(true)
    expect(v).toMatchObject({ owner: 'joss', user: 'joss', asking: null, used: true })
    expect(g.city.moneyOf('joss')).toBe(1000 - makeOf(v).price)
    expect(g.city.balance('city')).toBe(before + makeOf(v).price)
    expect(choose(g, 'joss', { step: 'buy', vehicle: v.id, amount: makeOf(v).price })).toBe(false)
    expect(g.w.people.joss!.place).toBe('showroom')
    expectTidy(g)
  })

  it('refuses children, empty pockets, wrong prices and the city’s own', () => {
    const g = makeGame()
    const v = find(g, 'runabout')

    purse(g, 'sami', 5000)
    purse(g, 'nia', 1000)
    expect(buy(g, 'sami', v)).toBe(false)
    expect(buy(g, 'nia', v)).toBe(false)
    expect(choose(g, 'nia', { step: 'buy', vehicle: v.id, amount: 1 })).toBe(false)
    expect(choose(g, 'nia', { step: 'buy', vehicle: find(g, 'bicycle', true).id, amount: 84 })).toBe(false)
    expect(g.city.moneyOf('nia')).toBe(1000)
    expectTidy(g)
  })

  it('gets Tomas the boat he’s been saving for', () => {
    const g = makeGame()
    const tomas = g.w.people.tomas!

    purse(g, 'tomas', 960)
    g.city.transfer(bankOf('tomas'), savingsOf('tomas'), 750, 'test')
    g.w.time = 10 * HOUR

    const option = g.decisions
      .optionsFor(tomas, { type: 'free' })
      .find((o) => o.act.do === 'ride' && o.act.ride.step === 'buy')!

    expect(option.label).toMatch(/motorboat/)
    expect(g.decisions.perform(tomas, { act: option.act, say: '', thought: '' })).toBe(true)
    g.decisions.aims.daily()
    expect(tomas.aim!.doneAt).not.toBeNull()
    expect(g.city.moneyOf('tomas')).toBe(160)
    expect(g.city.balance(savingsOf('tomas'))).toBe(0)
  })

  it('lets a grown-up buy their child a bicycle', () => {
    const g = makeGame()
    const v = find(g, 'bicycle')

    purse(g, 'ada', 500)
    expect(choose(g, 'ada', { step: 'give', vehicle: v.id, amount: v.asking!, child: 'mei' })).toBe(false)
    expect(choose(g, 'ada', { step: 'give', vehicle: v.id, amount: v.asking!, child: 'sami' })).toBe(true)
    expect(v).toMatchObject({ owner: 'ada', user: 'sami' })
  })

  it('puts a sold vehicle back in the showroom second hand', () => {
    const g = makeGame()
    const v = find(g, 'runabout')

    purse(g, 'raj', 2000)
    buy(g, 'raj', v)
    expect(choose(g, 'raj', { step: 'sell', vehicle: v.id, amount: garage(g).buyBackPrice(v) })).toBe(true)
    expect(v).toMatchObject({ owner: 'city', user: null, asking: 1085 })
    expect(g.city.moneyOf('raj')).toBe(2000 - 1550 + 868)
  })

  it('leaves vehicles to someone old enough, and sells them for a child', () => {
    const g = makeGame()
    const car = find(g, 'runabout')
    const bicycle = find(g, 'bicycle')

    purse(g, 'ada', 3000)
    buy(g, 'ada', car)
    buy(g, 'ada', bicycle)
    g.simulation.die(g.w.people.ada!, 'illness')
    expect(car).toMatchObject({ owner: 'city', user: null })
    expect(bicycle).toMatchObject({ owner: 'sami', user: 'sami' })
    expect(g.city.moneyOf('sami')).toBeGreaterThan(1400)
    expectTidy(g)
  })
})

describe('hiring', () => {
  it('lasts a day, and the money goes to whoever owns it', () => {
    const g = makeGame()
    const v = find(g, 'scooter')

    purse(g, 'raj', 2000)
    purse(g, 'joss', 300)
    expect(choose(g, 'raj', { step: 'invest', vehicle: v.id, amount: v.asking! })).toBe(true)

    const before = g.city.moneyOf('raj')

    expect(choose(g, 'joss', { step: 'hire', vehicle: v.id, amount: v.rent })).toBe(true)
    expect(g.city.moneyOf('raj')).toBe(before + v.rent)
    expect(v.user).toBe('joss')
    expect(choose(g, 'nia', { step: 'hire', vehicle: v.id, amount: v.rent })).toBe(false)
    expect(choose(g, 'raj', { step: 'sell', vehicle: v.id, amount: garage(g).buyBackPrice(v) })).toBe(false)
    g.w.time += DAY
    garage(g).hourly()
    expect(v).toMatchObject({ user: null, until: null, owner: 'raj' })
  })

  it('only lets under-18s have bicycles', () => {
    const g = makeGame()
    const [scooter, bicycle] = [find(g, 'scooter', true), find(g, 'bicycle', true)]

    purse(g, 'mei', 300)
    expect(choose(g, 'mei', { step: 'hire', vehicle: scooter.id, amount: scooter.rent })).toBe(false)
    expect(choose(g, 'mei', { step: 'hire', vehicle: bicycle.id, amount: bicycle.rent })).toBe(true)
  })

  it('takes a hired boat straight out, and a friend can come too', () => {
    const g = makeGame()
    const v = find(g, 'motorboat', true)
    const { nia, joss } = g.w.people

    dry(g)
    g.w.time = 10 * HOUR
    purse(g, 'nia', 500)
    expect(g.simulation.beach.start(nia!, 'sail')).toBe(false)
    expect(choose(g, 'nia', { step: 'hire', vehicle: v.id, amount: v.rent })).toBe(true)
    expect(nia).toMatchObject({ place: 'sea', riding: { model: 'motorboat' } })
    expect(g.simulation.beach.start(nia!, 'sail', joss!)).toBe(true)
    expect(joss!.place).toBe('sea')
  })
})

describe('getting around', () => {
  const trip = (g: Game, id: string) => {
    const p = g.w.people[id]!

    p.place = 'pier'
    p.needs.rest = 90
    p.wet = 0
    p.wearing = {}
    g.simulation.start(p, 'idle', 'Test', 'hall', 10)

    return p
  }

  it('is less tiring and drier by car', () => {
    const g = makeGame()

    wet(g)
    purse(g, 'joss', 0)
    purse(g, 'raj', 2000)
    buy(g, 'raj', find(g, 'runabout'))

    const walked = trip(g, 'joss')
    const drove = trip(g, 'raj')

    expect(walked).toMatchObject({ riding: null })
    expect(drove).toMatchObject({ riding: { model: 'runabout' }, wet: 0 })
    expect(walked.wet).toBeGreaterThan(0)
    expect(drove.needs.rest).toBeGreaterThan(walked.needs.rest)
  })

  it('by taxi pays the driver, and only when there is one', () => {
    const g = makeGame()
    const { dez } = g.w.people

    wet(g)
    g.city.random = () => 0
    purse(g, 'joss', 1000)
    expect(trip(g, 'joss').riding).toBeNull()

    dez!.doing = { what: 'work', text: 'Driving the taxi', since: 0, until: 1e9 }

    const before = g.city.moneyOf('dez')

    expect(trip(g, 'joss').riding).toMatchObject({ model: 'taxi' })
    expect(g.city.moneyOf('joss')).toBeLessThan(1000)
    expect(g.city.moneyOf('joss') + g.city.moneyOf('dez') - before).toBe(1000)
  })

  it('isn’t possible in something that’s broken until it’s mended', () => {
    const g = makeGame()
    const v = find(g, 'scooter')

    dry(g)
    purse(g, 'joss', 1000)
    buy(g, 'joss', v)
    v.repair = 50
    expect(trip(g, 'joss').riding).toBeNull()
    expect(choose(g, 'joss', { step: 'mend', vehicle: v.id, amount: 50 })).toBe(true)
    expect(trip(g, 'joss').riding).toMatchObject({ model: 'scooter' })
  })
})

describe('a handler', () => {
  it('can buy a vehicle for their own grown-up character, who hears by phone', () => {
    const g = makeMine(['ada', 'sami'])
    const v = find(g, 'runabout')
    const before = g.city.balance(purseOf(ME))
    const money = g.city.moneyOf('ada')

    expect(() => g.treat(ME, 'sami', v.id)).toThrow('too young')
    expect(() => g.treat(ME, 'tomas', v.id)).toThrow('isn’t one of your characters')
    expect(() => g.treat(ME, 'ada', 'nothing')).toThrow('just bought')
    expect(g.treat(ME, 'ada', v.id)).toContain('a call from the showroom')
    expect(g.city.balance(purseOf(ME))).toBe(before - makeOf(v).price)
    expect(g.city.moneyOf('ada')).toBe(money)
    expect(v).toMatchObject({ owner: 'ada', user: 'ada' })
    expect(g.w.people.ada!.memories.at(-1)!.text).toContain('The showroom rang')
    expect(() => g.treat(ME, 'ada', v.id)).toThrow('just bought')
    expect(new Views(g, g.cfg).detail(g.w.people.ada!, ME).vehicles).toHaveLength(1)
  })

  it('tells the AI what someone owns', () => {
    const g = makeMine(['ada'])

    g.treat(ME, 'ada', find(g, 'runabout').id)

    const ask = new Mind(g.city, g.decisions).momentAsk(g.w.people.ada!, { type: 'free' }, [])

    expect(ask.user).toMatch(/You own a car by \w+\./)
  })
})
