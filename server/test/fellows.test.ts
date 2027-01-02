import { FELLOWS_PER_PAGE, REQUESTS_MAX, REQUEST_REST_DAYS, type FellowList } from '@singularity/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { Fellows } from '../src/models/handlers/fellows.ts'
import { openStore } from '../src/models/game/store.ts'
import { Views } from '../src/views/views.ts'
import { ME, makeMine } from './fake.ts'

/** Set TEST_DATABASE_URL to an empty database to check Postgres instead of files. */
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? ''

async function open(names: string[] = ['Kofi', 'Mina']) {
  const env = { DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')), DATABASE_URL }
  const cfg = { ...readConfig(env), worldId: `fellows-${Math.random()}` }
  const accounts = openAccountStore(cfg)
  const store = openStore(cfg)
  const game = makeMine([])
  const add = (id: string, name: string) =>
    accounts.add({ id, name, key: name.toLowerCase(), email: null, password: null, recovery: null })

  await accounts.open()
  await store.take()
  await add(ME, 'Legacy')
  for (const name of names) await add(`id-${name}`, name)

  const fellows = new Fellows(game, store, accounts.fellows, accounts.profiles)
  const list = async (who: string, list: FellowList, search = '', after = '') =>
    fellows.list(who, { list, search, after })
  const namesIn = async (...a: Parameters<typeof list>) => (await list(...a)).handlers.map((h) => h.name)

  return { cfg, accounts, store, game, fellows, list, names: namesIn }
}

afterEach(async () => {
  vi.restoreAllMocks()
  if (!DATABASE_URL) return

  const { default: pg } = await import('pg')
  const db = new pg.Client({ connectionString: DATABASE_URL })

  await db.connect()
  await db.query('truncate handlers cascade')
  await db.end()
})

describe('watch requests', () => {
  it('connects both handlers once the other says yes', async () => {
    const { fellows, names } = await open()

    expect((await fellows.act(ME, 'kofi', 'ask')).message).toMatch(/sent Kofi/)
    expect(await names(ME, 'asked')).toEqual(['Kofi'])
    expect(await names('id-Kofi', 'asking')).toEqual(['Legacy'])
    expect([await fellows.requests('id-Kofi'), await fellows.requests(ME)]).toEqual([1, 0])
    await expect(fellows.life(ME, 'Kofi', null)).rejects.toThrow(/aren’t Fellow/)
    await expect(fellows.act(ME, 'Kofi', 'accept')).rejects.toThrow(/changed/)
    await expect(fellows.act(ME, 'Kofi', 'ask')).rejects.toThrow(/already asked/)
    await fellows.act('id-Kofi', 'Legacy', 'accept')
    expect([await names(ME, 'fellows'), await names('id-Kofi', 'fellows')]).toEqual([['Kofi'], ['Legacy']])
    expect(await fellows.requests('id-Kofi')).toBe(0)
  })
  it('counts asking back as a yes', async () => {
    const { fellows, names } = await open()

    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'ask')
    expect(await names(ME, 'fellows')).toEqual(['Kofi'])
  })
  it('takes a no quietly, and waits a week before the same handler can ask again', async () => {
    const { fellows, names } = await open()

    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'decline')
    expect([await names(ME, 'asked'), await names('id-Kofi', 'asking')]).toEqual([[], []])
    await expect(fellows.act(ME, 'Kofi', 'ask')).rejects.toThrow(/in a week/)

    const later = Date.now() + REQUEST_REST_DAYS * 86_400_000 + 1000

    vi.spyOn(Date, 'now').mockReturnValue(later)
    await fellows.act(ME, 'Kofi', 'ask')
    expect(await names(ME, 'asked')).toEqual(['Kofi'])
  })
  it('lets either of them leave, and whoever left can ask again', async () => {
    const { fellows, names } = await open()

    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'accept')
    await fellows.act('id-Kofi', 'Legacy', 'part')
    expect([await names(ME, 'fellows'), await names('id-Kofi', 'fellows')]).toEqual([[], []])
    await expect(fellows.life(ME, 'Kofi', null)).rejects.toThrow(/aren’t Fellow/)
    await expect(fellows.act(ME, 'Kofi', 'ask')).rejects.toThrow(/in a week/)
    await fellows.act('id-Kofi', 'Legacy', 'ask')
    await expect(fellows.act(ME, 'Kofi', 'takeBack')).rejects.toThrow(/changed/)
    await fellows.act('id-Kofi', 'Legacy', 'takeBack')
    expect(await names(ME, 'asking')).toEqual([])
  })
  it('refuses nonsense, yourself and too many at once', async () => {
    const many = Array.from({ length: REQUESTS_MAX + 1 }, (_, i) => `Handler ${i}`)
    const { fellows } = await open(many)

    await expect(fellows.act(ME, 'Nobody', 'ask')).rejects.toThrow(/can’t find/)
    await expect(fellows.act(ME, 'Legacy', 'ask')).rejects.toThrow(/That’s you/)
    await expect(fellows.act(ME, 'Handler 1', 'toString')).rejects.toThrow(/choices/)
    for (const name of many.slice(1)) await fellows.act(ME, name, 'ask')
    await expect(fellows.act(ME, many[0], 'ask')).rejects.toThrow(/at once/)
  })
  it('finds handlers by the start of their name, a page at a time', async () => {
    const many = Array.from({ length: FELLOWS_PER_PAGE + 3 }, (_, i) => `Sam_${String(i).padStart(2, '0')}`)
    const { list, names } = await open([...many, 'Samira', 'Ama'])
    const first = await list(ME, 'found', 'SAM_')
    const second = await list(ME, 'found', 'SAM_', first.next!)

    expect([...first.handlers, ...second.handlers].map((h) => h.name)).toEqual(many)
    expect(second.next).toBeNull()
    expect(await names(ME, 'found', 's')).toEqual([])
    expect(await names(ME, 'found', 'legacy')).toEqual([])
    expect(await names(ME, 'found', '%%')).toEqual([])
  })
  it('remembers after a restart', async () => {
    const { fellows, accounts, cfg } = await open()

    await fellows.act(ME, 'Kofi', 'ask')
    await accounts.close()

    const again = openAccountStore(cfg)

    await again.open()
    expect(await again.fellows.count(ME, 'asked')).toBe(1)
    await again.close()
  })
})

describe('a fellow’s characters', () => {
  it('shows who they are and what the town saw, and nothing private', async () => {
    const { fellows, game, store, names } = await open()
    const { city } = game

    game.greet('id-Kofi')
    game.claim('id-Kofi', 'ada')
    city.tell('fun', ['ada'], 'Ada goes swimming', 'The water’s freezing.', 3, 'Something only Ada knows')
    city.confide('secret', 'change', ['ada'], 'Ada lets Tomas in on a secret', '“Nobody knows this.”', 4)
    city.tell('money', ['ada'], 'Ada is paid', '40 handsels.', 3)
    city.tell('fun', ['tomas'], 'Tomas goes fishing', 'Nothing bites.', 3)
    await store.save(city)
    expect((await fellows.view(ME, 'id-Kofi'))!.living).toEqual([])
    expect(await names(ME, 'found', 'kofi')).toEqual(['Kofi'])
    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'accept')

    const life = await fellows.life(ME, 'Kofi', null)
    const last = life.events.at(-1)!

    expect(life).toMatchObject({ name: 'Kofi', living: ['ada'], gone: [], more: false })
    expect(last.title).toBe('Ada goes swimming')
    expect(JSON.stringify(life)).not.toMatch(/only Ada knows|Nobody knows|40 handsels|Tomas goes/)
    expect((await fellows.life(ME, 'Kofi', last.id)).events.map((e) => e.id)).not.toContain(last.id)
    expect((await fellows.view(ME, 'id-Kofi'))!.living).toEqual(['ada'])
    await store.close()
  })
  it('shares PERSONALITY.MD with fellows only, and only while its handler wants that', async () => {
    const { fellows, game, store } = await open()
    const { city } = game
    const ada = game.w.people.ada!
    const views = new Views(game, game.cfg)
    const seen = async (who: string) => {
      const known = await fellows.idsOf(who)
      const { personality, personalityShared, awareness } = views.detail(ada, who, known)
      const story = views.story(game.w.events, who, known)
      const older = await store.older(city, 1e9, views.sight(who, known))

      return { personality, personalityShared, awareness, told: [story, older].map((l) => l.some((e) => e.private)) }
    }

    game.greet('id-Kofi')
    game.claim('id-Kofi', 'ada')
    ada.awareness = 90
    ada.personality!.changes.push({
      id: 1,
      at: 0,
      by: 'character',
      section: 'traits',
      before: null,
      after: 'I ask for help now.',
      because: 'Only Ada remembers this',
      undone: false,
    })
    city.confide('personality', 'change', ['ada'], 'Something changed in Ada', '“I ask for help now.”', 4)
    await store.save(city)
    expect(await seen('id-Kofi')).toMatchObject({ personalityShared: true, told: [true, true] })
    expect(await seen(ME)).toMatchObject({ personality: null, told: [false, false] })

    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'accept')

    const shared = await seen(ME)

    expect(shared).toMatchObject({ awareness: 'unaware', told: [true, true] })
    expect(shared.personality!.sections).toEqual(ada.personality!.sections)
    expect(shared.personality!.changes.at(-1)).toMatchObject({ after: 'I ask for help now.', because: '' })
    expect((await fellows.life(ME, 'Kofi', null)).events.at(-1)!.title).toBe('Something changed in Ada')
    expect(() => game.share(ME, 'ada', false)).toThrow(/isn’t one of your/)
    game.share('id-Kofi', 'ada', false)
    expect(await seen(ME)).toMatchObject({ personality: null, told: [false, false] })
    expect((await fellows.life(ME, 'Kofi', null)).events.some((e) => e.private)).toBe(false)
    expect(await seen('id-Kofi')).toMatchObject({ personalityShared: false, told: [true, true] })
    await store.close()
  })
  it('tells a confided secret only to the handlers of the people it’s about', async () => {
    const { game, store, fellows } = await open()
    const views = new Views(game, game.cfg)
    const secret = game.decisions.secrets.ownedBy(game.w.people.ada!)[0]!

    game.greet('id-Kofi')
    game.claim('id-Kofi', 'ada')
    await fellows.act(ME, 'Kofi', 'ask')
    await fellows.act('id-Kofi', 'Legacy', 'accept')
    game.decisions.secrets.confide(game.w.people.ada!, game.w.people.tomas!, secret, '')
    await store.save(game.city)

    for (const [who, sees] of [[ME, false], ['id-Kofi', true]] as const) {
      const known = await fellows.idsOf(who)
      const lists = [
        views.story(game.w.events, who, known),
        await store.older(game.city, 1e9, views.sight(who, known)),
      ]

      for (const list of lists) expect(list.some((e) => e.title.includes('secret') || e.title.includes('truth'))).toBe(sees)
    }

    await store.close()
  })
})
