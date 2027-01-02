import { DOORS, WHOLE_CITY, type Gaze, type PlaceId } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { Crowds } from '../src/views/crowds.ts'
import { Views } from '../src/views/views.ts'
import { ME, makeMine } from './fake.ts'

const at = (place: PlaceId, far: number): Gaze => ({ ...DOORS[place], far, find: null })

/** A city where sami is the handler's own, and thousands of others fill two places. */
function makeCrowded() {
  const game = makeMine(['sami'])
  const { people } = game.w
  const { ada } = people

  for (const p of Object.values(people)) p.place = 'hall'
  for (let i = 0; i < 3000; i++) {
    const id = `extra${i}`

    people[id] = { ...ada!, id, doing: { ...ada!.doing, what: 'idle' }, handler: undefined, relationships: {}, place: i % 3 ? 'square' : 'chapel' }
  }

  const views = new Views(game, game.cfg)
  const seen = (gaze: Gaze, open: string | null = null) => views.seenBy(ME, views.snapshot(), gaze, open).crowd

  return { game, people, seen }
}

describe('the people on the map', () => {
  it('names only the handler’s own from far away, and counts the rest', () => {
    const { people, seen } = makeCrowded()
    const crowd = seen(WHOLE_CITY)

    expect(crowd.named).toEqual(['sami'])
    expect(crowd.people[0]!.yours).toBe(true)
    expect(crowd.people.filter((p) => p.place === 'square')).toHaveLength(6)
    expect(crowd.rest).toEqual({ square: 1994, chapel: 1000, hall: Object.keys(people).length - 3001 })
  })
  it('adds the people who matter to them in a neighbourhood', () => {
    const { people, seen } = makeCrowded()

    people.extra0!.place = 'waterworks'
    people.sami!.relationships = {
      extra1: { id: 'extra1', label: 'sibling', closeness: 60, note: '' },
      extra2: { id: 'extra2', label: 'neighbour', closeness: 3, note: '' },
      extra0: { id: 'extra0', label: 'friend', closeness: 40, note: '' },
    }

    const { named } = seen(at('square', 70))

    expect(named).toContain('extra1')
    expect(named).not.toContain('extra2')
    expect(named).not.toContain('extra0')
    expect(named.length).toBeLessThan(40)
  })
  it('shows people on a street up to a limit, and counts who’s left', () => {
    const { seen } = makeCrowded()
    const crowd = seen(at('square', 20))
    const here = crowd.people.filter((p) => p.place === 'square')

    expect(here).toHaveLength(24)
    expect(crowd.rest.square).toBe(2000 - 24)
    expect(crowd.people.length).toBeLessThanOrEqual(200)
    expect(crowd.people.some((p) => p.place === 'chapel')).toBe(false)
  })
  it('names people indoors only when they have a handler', () => {
    const { people, seen } = makeCrowded()
    const inside = () => seen(at('chapel', 20)).people.filter((p) => p.place === 'chapel')

    expect(inside()).toEqual([])
    for (let i = 0; i < 60; i += 3) people[`extra${i}`]!.handler = 'someone'
    expect(inside()).toHaveLength(9)
  })
  it('always includes whoever is being looked for or read about', () => {
    const { seen } = makeCrowded()

    expect(seen({ ...WHOLE_CITY, find: 'extra7' }, 'extra9').named.sort()).toEqual(['extra7', 'extra9', 'sami'])
    expect(seen({ ...WHOLE_CITY, find: 'constructor' }, 'nobody').named).toEqual(['sami'])
  })
  it('keeps people in view while they walk away, and says where new faces came from', () => {
    const { people } = makeCrowded()
    let now = 0
    const crowds = new Crowds(() => now)
    const look = (gaze: Gaze) => {
      const { people: seen, trips } = crowds.now(people).from(gaze, ME, [], [])

      return { seen: seen.map((p) => p.id), trips }
    }

    look(at('chapel', 20))
    people.extra3 = { ...people.extra3!, place: 'waterworks' }
    now = 1000
    expect(look(at('chapel', 20)).seen).toContain('extra3')
    expect(look(at('waterworks', 20)).trips.extra3).toMatchObject([
      { at: 1000, from: 'chapel', to: 'waterworks', riding: null },
    ])
    now = 92_000
    expect(look(at('waterworks', 20)).trips).toEqual({})
    expect(look(at('chapel', 20)).seen).not.toContain('extra3')
  })
  it('shows everyone who looks from the same spot the same people, trips and parking', () => {
    const { people } = makeCrowded()
    const crowds = new Crowds(() => 5000)

    people.extra1!.riding = { model: 'runabout', colour: 'red' }
    crowds.now(people)
    people.extra1 = { ...people.extra1!, place: 'beach' }

    const gaze = at('square', 20)
    const mine = crowds.now(people).from(gaze, ME, [], [])
    const theirs = crowds.now(people).from(gaze, 'someone', [], [])
    const extras = new Set(mine.named)

    expect(theirs.people.map((p) => p.id)).toEqual(mine.people.map((p) => p.id).filter((id) => !extras.has(id)))
    expect(theirs.trips).toEqual(mine.trips)
    expect(theirs.trips.extra1![0]!.end).toEqual(theirs.kerbs.extra1![0]!.bay)
    for (const [id, spot] of Object.entries(theirs.spots)) expect(mine.spots[id]).toBe(spot)
  })
  it('tells of all the trips someone makes in a row, until they have been there for a while', () => {
    const { people } = makeCrowded()
    let now = 0
    const crowds = new Crowds(() => now)
    const trips = () => crowds.now(people).from(at('beach', 20), ME, ['extra1'], []).trips.extra1?.map((t) => t.to)
    const go = (to: PlaceId, seconds: number) => {
      people.extra1 = { ...people.extra1!, place: to }
      for (const end = seconds * 1000; now < end; now += 4000) crowds.now(people)
    }

    trips()
    go('pier', 80)
    go('beach', 160)
    expect(trips()).toEqual(['pier', 'beach'])
    go('beach', 176)
    expect(trips()).toBeUndefined()
  })
  it('leaves room for the people staying when many set off at once', () => {
    const { people } = makeCrowded()
    const crowds = new Crowds(() => 0)

    crowds.now(people)
    for (let i = 1; i < 1500; i += 3) people[`extra${i}`] = { ...people[`extra${i}`]!, place: 'waterworks' }

    const { people: seen } = crowds.now(people).from(at('square', 20), ME, [], [])

    expect(seen.filter((p) => p.place === 'waterworks')).toHaveLength(40)
    expect(seen.filter((p) => p.place === 'square')).toHaveLength(24)
  })
})
