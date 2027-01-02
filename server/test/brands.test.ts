import { BUNDLES, PLACES, VEHICLES, contentsOf, thingName, makeOf, type VehicleModelId } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { Game } from '../src/models/game/game.ts'
import { bankOf } from '../src/models/game/world.ts'
import { makeGame } from './fake.ts'

const MAKERS = /Tafi|Sauri|Ijeva|Solafe|Ruwa|Olavela/
const COLOURED = /\b(red|yellow|teal|blue|cream|white) (bicycle|scooter|car|open-top)/

const find = (g: Game, model: VehicleModelId) =>
  g.simulation.vehicles.all().find((v) => v.model === model && v.asking !== null)!

describe('brands', () => {
  it('has a maker for every vehicle in every colour', () => {
    for (const { makes } of Object.values(VEHICLES)) {
      const colours = makes.flatMap((m) => m.colours)

      expect(new Set(colours).size).toBe(colours.length)
      for (const { brand } of makes) expect(brand).toMatch(MAKERS)
    }
  })

  it('gives each maker its own price, and something better or worse than the others', () => {
    for (const { makes } of Object.values(VEHICLES)) {
      const prices = makes.map((m) => m.price)

      expect(new Set(prices).size).toBe(prices.length)
      expect(prices).toEqual([...prices].sort((a, b) => a - b))
      expect(new Set(makes.map((m) => `${m.speed} ${m.trouble}`)).size).toBe(makes.length)
    }
  })

  it('charges what the maker charges, in new worlds and in ones saved before', () => {
    const g = makeGame()
    const v = find(g, 'scooter')

    v.asking = 1
    v.rent = 1
    new Game(g.city, g.cfg, g.ai)

    expect(v).toMatchObject({ asking: makeOf(v).price, rent: makeOf(v).rent })
  })

  it('has every make for sale after a week', () => {
    const g = makeGame()

    g.simulation.vehicles.weekly()

    for (const { brand } of VEHICLES.scooter.makes)
      expect(
        g.simulation.vehicles.all().some((v) => v.model === 'scooter' && v.asking !== null && makeOf(v).brand === brand),
      ).toBe(true)
  })

  it('lets bold people pick speed and careful people pick something that lasts', () => {
    const picked = (bold: number) => {
      const g = makeGame()
      const joss = g.w.people.joss!
      const { garage } = g.decisions as unknown as { garage: { favourite: (...a: unknown[]) => Parameters<typeof makeOf>[0] } }

      g.simulation.vehicles.weekly()
      joss.traits.bold = bold
      g.city.transfer('handler', bankOf('joss'), 20_000, 'test')

      const scooters = g.simulation.vehicles.all().filter((v) => v.model === 'scooter' && v.asking !== null)

      return makeOf(garage.favourite(joss, scooters, scooters[0])).brand
    }

    expect([picked(1), picked(0)]).toEqual(['Sauri', 'Ijeva'])
  })

  it('names the maker when someone’s choosing, and not in the story', () => {
    const g = makeGame()
    const joss = g.w.people.joss!
    const v = find(g, 'scooter')
    const told = g.w.events.length

    g.city.transfer('handler', bankOf('joss'), 800, 'test')
    expect(g.simulation.vehicles.branded(v)).toBe(`a scooter by ${makeOf(v).brand}`)
    expect(
      g.decisions.perform(joss, {
        act: { do: 'ride', ride: { step: 'buy', vehicle: v.id, amount: v.asking! } },
        say: '',
        thought: '',
      }),
    ).toBe(true)

    const story = g.w.events.slice(told).map((e) => `${e.title} ${e.text}`).join('\n')

    expect(story).toContain('a scooter')
    expect(story).not.toMatch(MAKERS)
    expect(story).not.toMatch(COLOURED)
    expect(joss.memories.at(-1)!.text).toMatch(/^I bought a scooter for/)
    expect(g.simulation.vehicles.describe(joss)).toMatch(/^You own a scooter by \w+\.$/)
  })

  it('renames vehicles and beliefs in worlds saved before', () => {
    const g = makeGame()
    const [v, belief] = [find(g, 'bicycle'), g.w.people.edda!.personality!.sections.beliefs[1]!]

    v.name = 'the yellow bicycle'
    belief.text = 'The Unseen Hand helps those who are on time.'
    new Game(g.city, g.cfg, g.ai)

    expect(v.name).toBe('the bicycle')
    expect(belief.text).toBe('The Watcher helps those who are on time.')
  })
})

describe('names', () => {
  it('only mentions a colour where people would', () => {
    expect(thingName({ kind: 'sofa', colour: 'green' })).toBe('green sofa')
    expect(thingName({ kind: 'plant', colour: 'white' })).toBe('plant in a white pot')
    expect(thingName({ kind: 'desk', colour: 'brown' })).toBe('desk')
    expect(thingName({ kind: 'tv', colour: 'black' })).toBe('TV')
    expect(contentsOf(BUNDLES.golden_lounge)).toContain('a gold floor lamp')
  })

  it('calls places by their names', () => {
    expect(PLACES.chapel.name).toBe('the Velonian chapel')
    expect(PLACES.beach.name).toBe('Okun Beach')
    expect(PLACES.showroom.name).toBe('the Rueda showroom')
  })
})
