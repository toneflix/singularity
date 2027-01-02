import type { CrowdView, PersonGlance } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { StreetLife } from '../../client/src/city/StreetLife.ts'
import { Crowds } from '../src/views/crowds.ts'
import { makeGame } from './fake.ts'

const START = 1_800_000_000_000

/** A city a few people cross, by car, taxi, boat and on foot. */
function makeTrips() {
  let now = START
  const { people } = makeGame().w
  const crowds = new Crowds(() => now)
  const ids = Object.keys(people).slice(0, 4)
  const rides = [{ model: 'runabout', colour: 'red' }, { model: 'taxi', colour: 'yellow' }, null, null] as const
  const look = (at: number): CrowdView => {
    now = at

    const view = crowds.now(people, 1).from({ x: 0, z: 0, far: 260, find: null }, 'nobody', ids, [])

    return { ...view, homes: [], people: view.people.map((p) => ({ ...p, age: 30 })) as unknown as PersonGlance[] }
  }

  for (const id of ids) people[id] = { ...people[id]!, place: 'square', riding: undefined, job: null }
  look(START)
  for (const [i, id] of ids.entries())
    people[id] = { ...people[id]!, place: i === 3 ? 'sea' : 'beach', riding: rides[i] ?? undefined }

  return { look, ids, people }
}

const seen = (life: StreetLife) => ({
  tram: life.tram,
  movers: life.movers.map((m) => [m.at, m.vehicle, m.who?.layers.length]),
  journeys: life.journeys.map(([id, now]) => [id, now.at]),
  standing: life.standing.map((p) => [p.at, p.vehicle, p.door]),
})

/** Plays the city on one screen, at a given number of frames a second. */
function play(life: StreetLife, from: number, to: number, frame: number) {
  for (let t = from; t < to; t += frame) life.step(t)
  life.step(to)
}

describe('the city on two screens', () => {
  it('shows the same people doing the same things, whenever somebody joins', () => {
    const { look, ids, people } = makeTrips()
    const [early, late] = [new StreetLife(() => {}), new StreetLife(() => {})]

    early.update(look(START + 20), false)
    play(early, START + 20, START + 12_000, 16)
    late.update(look(START + 12_000), false)
    late.step(START + 12_000)
    expect(late.journeys.map(([id]) => id).sort()).toEqual([...ids].sort())
    expect(seen(late)).toEqual(seen(early))

    play(early, START + 12_000, START + 45_000, 16)
    play(late, START + 12_000, START + 45_000, 33)
    expect(seen(late)).toEqual(seen(early))

    look(START + 44_000)
    people[ids[3]!] = { ...people[ids[3]!]!, place: 'pier' }
    people[ids[2]!] = { ...people[ids[2]!]!, place: 'chapel' }

    const news = look(START + 45_000)

    early.update(news, false)
    play(early, START + 45_000, START + 60_000, 16)
    play(late, START + 45_000, START + 60_000, 16)
    late.update(news, false)
    late.step(START + 60_000)
    expect(late.journeys.map(([id]) => id)).toEqual(expect.arrayContaining(ids.slice(2)))
    expect(late.journeys.map(([id, { at }]) => [id, at])).toEqual(
      early.journeys.map(([id, { at }]) => [id, at]),
    )

    play(early, START + 60_000, START + 120_000, 50)
    play(late, START + 60_000, START + 120_000, 100)
    expect(early.journeys).toEqual([])
    expect(seen(late)).toEqual(seen(early))
  })
})
