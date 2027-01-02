import { PEOPLE_PER_PAGE, type PeopleQuery } from '@singularity/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { Directory } from '../src/models/handlers/directory.ts'
import { Views } from '../src/views/views.ts'
import { ME, makeMine } from './fake.ts'

const OTHER = 'other'

async function makeDirectory() {
  const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')) })
  const store = openAccountStore(cfg)
  const game = makeMine(['sami'])

  await store.open()

  for (const [id, name] of [
    [ME, 'Legacy'],
    [OTHER, 'Zoë_Quill'],
  ] as const)
    await store.add({ id, name, key: name.toLowerCase(), email: null, password: null, recovery: null })

  game.greet(OTHER)
  game.claim(OTHER, 'ada')

  const directory = new Directory(game, new Views(game, cfg), new Accounts(store))
  const find = (some: Partial<PeopleQuery>) => directory.find(ME, { group: 'watched', search: '', page: 0, ...some })

  return { game, find }
}

describe('the People page', () => {
  it('puts everyone in one of three groups, with the handler’s own first', async () => {
    const { game, find } = await makeDirectory()
    const { people, counts } = await find({})

    expect(people).toMatchObject([
      { person: { id: 'sami', yours: true }, handler: 'Legacy' },
      { person: { id: 'ada', yours: false }, handler: 'Zoë_Quill' },
    ])
    expect(counts.watched + counts.npcs + counts.unassigned).toBe(Object.keys(game.w.people).length)
    expect((await find({ group: 'unassigned' })).people.every((p) => p.handler === null)).toBe(true)
  })
  it('gives a page at a time, without missing or repeating anyone', async () => {
    const { game, find } = await makeDirectory()
    const { ada } = game.w.people

    for (let i = 0; i < 30; i++) game.w.people[`extra${i}`] = { ...ada!, id: `extra${i}`, kind: 'npc', handler: undefined }

    const first = await find({ group: 'npcs' })
    const seen = new Set<string>()

    for (let page = 0; page < first.pages; page++) {
      const { people } = await find({ group: 'npcs', page })

      expect(people.length).toBeLessThanOrEqual(PEOPLE_PER_PAGE)
      people.forEach(({ person }) => seen.add(person.id))
    }

    expect(seen.size).toBe(first.counts.npcs)
    expect((await find({ group: 'npcs', page: 99 })).page).toBe(first.pages - 1)
  })
  it('finds people by name, handler, job, tribe and age, in any order', async () => {
    const { game, find } = await makeDirectory()
    const { ada } = game.w.people
    const ids = async (search: string) => (await find({ search })).people.map(({ person }) => person.id)

    for (const search of ['ad', 'zoe', 'QUILL baker', `ada ${ada!.surname}`, `${ada!.tribe} ada`, `ada ${game.city.ageOf(ada!)}`])
      expect(await ids(search), search).toEqual(['ada'])

    expect(await ids('legacy')).toEqual(['sami'])
    expect(await ids('ada legacy')).toEqual([])
  })
  it('counts matches in the other groups too', async () => {
    const { find } = await makeDirectory()

    expect(await find({ group: 'npcs', search: 'zoe' })).toMatchObject({
      people: [],
      counts: { watched: 1, npcs: 0, unassigned: 0 },
    })
  })
  it('never finds people by what only their handler can see', async () => {
    const { game, find } = await makeDirectory()

    game.w.people.ada!.thought = 'zanzibar'
    expect((await find({ search: 'zanzibar' })).counts).toEqual({ watched: 0, npcs: 0, unassigned: 0 })
  })
  it('finds everyone at a place, and everyone who could be something to someone', async () => {
    const { game, find } = await makeDirectory()

    for (const p of Object.values(game.w.people)) p.place = 'docks'
    game.w.people.ada!.place = game.w.people.sami!.place = 'pier'
    game.w.people.sami!.alive = false
    expect((await find({ group: 'everyone', at: 'pier' })).people.map(({ person }) => person.id)).toEqual(['ada'])

    const carers = await find({ group: 'everyone', fits: { as: 'grandparent', age: 20 } })

    expect(carers.people.length).toBeGreaterThan(0)
    expect(carers.people.every(({ person }) => person.age >= 56)).toBe(true)
    expect((await find({ group: 'everyone', fits: { as: 'partner', age: 12 } })).people).toEqual([])
  })
  it('makes sense of a request that doesn’t', async () => {
    const { find } = await makeDirectory()

    expect(await find({ group: 'x', search: 5, page: 'y' } as never)).toMatchObject({ group: 'watched', search: '', page: 0 })
  })
  it('keeps those who have died, after the living', async () => {
    const { game, find } = await makeDirectory()

    game.w.people.sami!.alive = false
    expect((await find({})).people.map(({ person }) => person.id)).toEqual(['ada', 'sami'])
  })
})
