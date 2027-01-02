import { DAY, HOUR, YEAR, garmentOf, isOutdoors, outfit, seasonOf, weatherAt } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import type { Game } from '../src/models/game/game.ts'
import type { Person } from '../src/models/game/world.ts'
import { makeGame, play } from './fake.ts'

const SEED = 12345

const WARM = outfit({
  top: 'sweater navy',
  bottom: 'trousers navy',
  shoes: 'boots brown',
  jacket: 'coat navy',
  hat: 'beanie navy',
  neck: 'scarf red',
  hands: 'gloves red',
  umbrella: 'umbrella red',
})

const LIGHT = outfit({ top: 'tee white', bottom: 'shorts navy', shoes: 'trainers white' })

/** Moves the clock to the first moment the weather is like this. */
function until(g: Game, like: (w: { sky: string; temperature: number }) => boolean) {
  const { weather } = g.simulation

  for (let t = g.w.time; t < g.w.time + 40 * YEAR; t += HOUR)
    if (like(weather.at(t))) {
      g.w.time = t

      return
    }

  throw new Error('That weather never comes.')
}

function out(g: Game, p: Person, wearing = LIGHT) {
  p.place = 'pier'
  p.doing = { what: 'idle', text: 'Waiting', since: g.w.time, until: g.w.time + DAY }
  p.wearing = wearing
  p.wardrobe = Object.values(wearing).map((x) => ({ ...x, liked: 1 }))

  return p
}

const hours = (g: Game, p: Person, n: number) => {
  for (let i = 0; i < n * 6; i++) g.simulation.weather.live(p)
}

describe('the sky', () => {
  it('is the same for everyone who looks, and changes with the seasons', () => {
    const average = (season: string) => {
      const all = Array.from({ length: 48 * 30 }, (_, i) => i * 6 * HOUR).filter((t) => seasonOf(t) === season)

      return all.reduce((sum, t) => sum + weatherAt(SEED, t).temperature, 0) / all.length
    }

    expect(weatherAt(SEED, 5000)).toEqual(weatherAt(SEED, 5000))
    expect(average('summer')).toBeGreaterThan(average('spring') + 4)
    expect(average('winter')).toBeLessThan(average('autumn') - 4)
  })
  it('only snows when it’s cold, and has every kind of weather in a few years', () => {
    const all = Array.from({ length: 48 * 20 }, (_, i) => weatherAt(SEED, i * 6 * HOUR))

    expect(new Set(all.map((w) => w.sky)).size).toBe(6)
    expect(all.filter((w) => w.sky === 'snow').every((w) => w.temperature <= 2)).toBe(true)
  })
  it('turns to a storm when one blows in, then back again', () => {
    const g = makeGame()
    const { weather } = g.simulation

    until(g, (w) => w.sky === 'clear')
    weather.brew(HOUR)
    expect(weather.now.sky).toBe('storm')
    g.w.time += HOUR
    expect(weather.now.sky).toBe(weatherAt(weather.seed, g.w.time).sky)
  })
})

describe('being out in it', () => {
  it('soaks people without a coat or umbrella, and they dry off indoors', () => {
    const g = makeGame()
    const { weather } = g.simulation
    const p = g.w.people.nia!

    until(g, (w) => w.sky === 'rain')
    hours(g, out(g, p), 2)
    expect(weather.exposure(p)).toBe('soaked')

    p.place = 'clinic'
    hours(g, p, 3)
    expect(weather.exposure(p)).toBeNull()

    hours(g, out(g, p, WARM), 2)
    expect(weather.exposure(p)).toBeNull()
  })
  it('wears down anyone dressed for the wrong weather', () => {
    const g = makeGame()
    const { weather } = g.simulation
    const p = g.w.people.nia!

    until(g, (w) => w.sky === 'clear' && w.temperature <= 0)

    const before = { calm: (p.needs.calm = 80), health: (p.health = 90) }

    hours(g, out(g, p), 3)
    expect(weather.exposure(p)).toBe('cold')
    expect(p.needs.calm).toBeLessThan(before.calm)
    expect(p.health).toBeLessThan(before.health)
    expect(weather.exposure(out(g, p, WARM))).toBeNull()

    until(g, (w) => w.temperature >= 28)
    expect(weather.exposure(p)).toBe('hot')
    expect(weather.exposure(out(g, p))).toBeNull()
  })
  it('sends people with nothing to do home, but not people at work', () => {
    const g = makeGame()
    const p = out(g, g.w.people.nia!)

    g.simulation.weather.brew(HOUR)
    expect(g.simulation.weather.drivesIn(p)).toBe(true)
    p.doing.what = 'work'
    expect(g.simulation.weather.drivesIn(p)).toBe(false)
  })
})

describe('dressing for it', () => {
  const warmth = (p: Person) => Object.values(p.wearing!).reduce((sum, x) => sum + garmentOf(x).warmth, 0)

  const dressedOn = (like: (w: { temperature: number }) => boolean) => {
    const g = makeGame()

    until(g, like)

    const all = g.city.living().filter((p) => g.city.ageOf(p) >= 3)

    for (const p of all) g.simulation.wardrobe.dress(p, 'free')

    return all.reduce((sum, p) => sum + warmth(p), 0) / all.length
  }

  it('puts more on when it’s cold', () => {
    expect(dressedOn((w) => w.temperature <= 0)).toBeGreaterThan(dressedOn((w) => w.temperature >= 28) + 5)
  })
  it('has careful people take an umbrella out in the rain and leave it at the door', () => {
    const g = makeGame()
    const p = g.w.people.nia!

    until(g, (w) => w.sky === 'rain')
    out(g, p, WARM)
    p.traits.bold = 0.1
    p.place = p.home
    p.wearing = LIGHT
    p.wardrobe!.push(...Object.values(LIGHT).map((x) => ({ ...x, liked: 1 })))
    g.simulation.start(p, 'idle', 'Out', 'square', 60)
    expect(p.wearing.umbrella).toBeTruthy()
    g.simulation.start(p, 'rest', 'Home', p.home, 60)
    expect(p.wearing.umbrella).toBeUndefined()
    expect(p.wearing.jacket?.kind).not.toBe('coat')
  })
  it('puts people who work outside in a raincoat, not under an umbrella', () => {
    const g = makeGame()
    const p = g.w.people.tomas!

    until(g, (w) => w.sky === 'rain')
    g.simulation.wardrobe.dress(p, 'work')
    expect(p.wearing!.jacket!.kind).toBe('raincoat')
    expect(p.wearing!.umbrella).toBeUndefined()
  })
  it('points people at what they’re missing, even when money is short', () => {
    const g = makeGame()
    const { wardrobe } = g.simulation
    const p = out(g, g.w.people.raj!)

    until(g, (w) => w.temperature <= 0)
    p.lastShopped = g.w.time - 2 * DAY
    expect(wardrobe.lacks(p)).toBe('warm')
    expect(wardrobe.offers(p).length).toBeGreaterThan(0)
    expect(wardrobe.offers(p).every((x) => garmentOf(x).warmth > 0)).toBe(true)
  })
  it('lets someone kind give the scarf off their neck', () => {
    const g = makeGame()
    const { decisions } = g
    const p = g.w.people.nia!
    const other = g.w.people.joss!

    until(g, (w) => w.temperature <= 0 && w.sky === 'clear')

    for (const o of g.city.living()) o.place = 'clinic'

    out(g, p, WARM)
    out(g, other)

    const option = decisions.optionsFor(p, { type: 'free' }).find((o) => o.act.do === 'give_clothes')!
    const act = option.act as Extract<typeof option.act, { do: 'give_clothes' }>

    expect(option.label).toContain('because they’re freezing')
    expect(decisions.perform(p, { act, say: '', thought: '' })).toBe(true)
    expect(other.wearing![act.piece.slot]).toMatchObject({ kind: act.piece.kind })
    expect(p.wearing![act.piece.slot]).toBeUndefined()
    expect(p.wardrobe!.some((x) => x.kind === act.piece.kind)).toBe(false)
    expect(decisions.optionsFor(p, { type: 'free' }).some((o) => o.act.do === 'give_clothes')).toBe(false)
  })
})

describe('a year of weather', () => {
  it('doesn’t stop the city, and nobody strolls in a storm for long', async () => {
    const g = makeGame({}, {}, 3)
    let strolls = 0
    let storms = 0

    for (let i = 0; i < 12 * 24; i++) {
      await play(g, 1 / 48)
      g.advance(30)

      if (g.simulation.weather.now.sky !== 'storm') continue

      storms++
      strolls += g.city.living().filter((p) => p.doing.what === 'idle' && !p.alone && isOutdoors(p.place)).length
    }

    expect(g.city.living().length).toBeGreaterThan(13)
    expect(strolls).toBeLessThanOrEqual(storms)
    expect(g.city.totalSupply()).toBe(g.w.supply)
  })
})
