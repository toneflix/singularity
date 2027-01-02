import { EMBRACE, WHOLE_CITY, isOutdoors, partsAt, type PersonGlance, type PlaceId } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { StreetLife } from '../../client/src/city/StreetLife.ts'
import { Crowds } from '../src/views/crowds.ts'
import { Views } from '../src/views/views.ts'
import { warm } from '../src/models/game/world.ts'
import { ME, makeMine } from './fake.ts'

/** A city where Nia and Joss are together, and both have nothing to do. */
function makeCouple(place: PlaceId | 'home' = 'pier') {
  const game = makeMine(['nia'])
  const { w, decisions, simulation } = game
  const { nia, joss } = w.people as Record<string, NonNullable<(typeof w.people)[string]>>

  w.time = 12 * 60
  if (place === 'home') simulation.homes.moveIn(joss!, simulation.homes.of(nia!)!)

  for (const [p, o] of [
    [nia!, joss!],
    [joss!, nia!],
  ] as const) {
    warm(p, o.id, 80)
    p.relationships[o.id]!.label = 'partner'
    p.place = place === 'home' ? p.home : place
    p.doing = { what: 'idle', text: '', since: 0, until: 1e9 }
  }

  const act = (p: typeof nia, what: 'kiss' | 'kiss_back', further = false) =>
    decisions.perform(p!, { act: { do: what, to: p === nia ? 'joss' : 'nia', further }, say: '', thought: '' })
  const offers = (p: typeof nia, why: Parameters<typeof decisions.optionsFor>[1] = { type: 'free' }) =>
    decisions.optionsFor(p!, why).filter((o) => /^kiss/.test(o.act.do))

  return { game, w, simulation, nia: nia!, joss: joss!, act, offers }
}

describe('making out', () => {
  it('takes two: one kisses, and the other kisses back or doesn’t', () => {
    const { w, nia, joss, act, offers } = makeCouple()

    expect(offers(nia).length).toBeGreaterThan(0)
    expect(act(nia, 'kiss')).toBe(true)
    expect(nia.embrace).toBeUndefined()
    expect(joss.waiting).toMatchObject([{ type: 'kissed', by: 'nia', further: false }])
    expect(offers(joss, joss.waiting[0])).toHaveLength(1)
    expect(act(joss, 'kiss_back')).toBe(true)
    expect(nia.embrace).toMatchObject({ with: 'joss', place: 'pier', further: false })
    expect(w.events.at(-1)).toMatchObject({ kind: 'love', title: 'Nia and Joss kiss at the pier' })
    expect(offers(nia)).toEqual([])
  })
  it('only goes further when both of them want it to', () => {
    const { joss, offers } = makeCouple()
    const further = (wanted: boolean) =>
      offers(joss, { type: 'kissed', by: 'nia', further: wanted, text: '' }).some((o) => 'further' in o.act && o.act.further)

    expect(further(false)).toBe(false)
    expect(further(true)).toBe(true)
  })
  it('is never for anyone under 18, or anyone who isn’t together', () => {
    const { w, nia, joss, act, offers } = makeCouple()
    const { born } = joss

    joss.born = w.time - 17 * 12 * 24 * 60
    expect(offers(nia)).toEqual([])
    expect(act(nia, 'kiss')).toBe(false)
    expect(act(joss, 'kiss_back', true)).toBe(false)

    joss.born = born
    joss.relationships.nia!.label = 'friend'
    expect(offers(nia)).toEqual([])
    expect(act(nia, 'kiss')).toBe(false)
  })
  it('never goes further with a child at home', () => {
    const { w, simulation, nia, joss, act, offers } = makeCouple('home')
    const sami = w.people.sami!

    expect(offers(nia)).toHaveLength(2)
    simulation.homes.moveIn(sami, simulation.homes.of(nia)!)
    sami.place = sami.home
    expect(offers(nia)).toHaveLength(1)
    expect(act(joss, 'kiss_back', true)).toBe(true)
    expect(joss.embrace!.further).toBe(false)
  })
  it('takes a couple home together, where a guest counts as being in', () => {
    const { simulation, nia, joss, act } = makeCouple()

    act(joss, 'kiss_back', true)

    const host = simulation.homes.all().find((h) => simulation.homes.isIn(nia, h))!

    expect(simulation.homes.inside(host)).toEqual(expect.arrayContaining([nia, joss]))
    simulation.start(joss, 'idle', '', 'square', 30)
    simulation.start(nia, 'idle', '', 'square', 30)
    expect(simulation.homes.inside(host)).not.toContain(joss)
    expect(simulation.homes.inside(host)).not.toContain(nia)
  })
  it('keeps what happens at home between the couple and their handlers', () => {
    const { game, w, joss, act } = makeCouple('home')
    const views = new Views(game, game.cfg)

    act(joss, 'kiss_back', true)

    const event = w.events.at(-1)!

    expect(event.kind).toBe('love')
    expect(views.story([event], ME, new Set())).toEqual([event])
    expect(views.story([event], 'someone', new Set())).toEqual([])
    expect(views.glance(joss, ME).doing).toBe('Curled up with Nia')
    expect(views.glance(joss, 'someone').doing).toBe('At home')
    expect(views.detail(joss, 'someone').doing).toBe('At home')
  })
})

describe('the love bubble', () => {
  const START = 1_800_000_000_000

  function makeScene(place: PlaceId | 'home', further: boolean) {
    const couple = makeCouple(place)
    let now = START
    const crowds = new Crowds(() => now)
    const look = (at: number) => {
      now = at

      const view = crowds.now(couple.w.people).from(WHOLE_CITY, ME, ['joss'], [])

      return { ...view, homes: [], people: view.people.map((p) => ({ ...p, age: 30, wearing: {} })) as unknown as PersonGlance[] }
    }

    look(START)
    couple.act(couple.joss, 'kiss_back', further)

    return { ...couple, crowds, look }
  }

  it('lasts under two seconds', () => {
    expect(EMBRACE.bubble).toBeLessThan(2)
  })
  it('hides a couple, then cuts to them at home without showing the way there', () => {
    const { look } = makeScene('pier', true)
    const view = look(START + 1000)
    const [e] = view.embraces

    expect(e).toMatchObject({ who: ['joss', 'nia'], place: 'pier', home: null, further: true })
    expect(view.trips).toEqual({})

    const [early, late] = [new StreetLife(() => {}), new StreetLife(() => {})]
    const bubbleAt = e!.at + 1000 * (EMBRACE.meet + EMBRACE.kiss + 1) + 600

    early.update(view, false)
    for (let t = START + 1000; t < bubbleAt; t += 50) early.step(t)
    early.step(bubbleAt)
    late.update(view, false)
    late.step(bubbleAt)

    for (const life of [early, late]) {
      expect(life.embracing).toHaveLength(1)
      expect(life.embracing[0]!.hidden).toBe(true)
      expect(life.placed(view).find((p) => p.id === 'nia')!.place).toBe('pier')
    }
    expect(early.embracing[0]!.lovers.map((l) => l.at)).toEqual(late.embracing[0]!.lovers.map((l) => l.at))

    early.step(partsAt(e!) + 800)
    expect(early.embracing).toEqual([])
    expect(isOutdoors(early.placed(view).find((p) => p.id === 'nia')!.place)).toBe(false)
  })
  it('makes anyone who leaves finish kissing first', () => {
    const { nia, look } = makeScene('pier', false)
    const [e] = look(START + 1000).embraces

    nia.place = 'square'
    expect(look(START + 2000).trips.nia).toMatchObject([{ at: partsAt(e!), from: 'pier', to: 'square' }])
  })
  it('tells nobody on the street about a couple at home', () => {
    const { nia, crowds, look } = makeScene('home', true)

    expect(look(START + 1000).embraces).toEqual([])
    expect(crowds.embracesIn(nia.address!)).toHaveLength(1)
  })
})
