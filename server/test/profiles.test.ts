import { BIO_MAX, PICTURE_MAX, PICTURE_SIZE, PROFILE_PEOPLE } from '@singularity/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore, type AccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { sizeOfJpeg } from '../src/models/handlers/jpeg.ts'
import { Leaderboard } from '../src/models/handlers/leaderboard.ts'
import { Profiles } from '../src/models/handlers/profiles.ts'
import { Views } from '../src/views/views.ts'
import { makeGame } from './fake.ts'

/** Set TEST_DATABASE_URL to an empty database to check Postgres instead of files. */
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? ''

const stores: AccountStore[] = []
let made = 0

afterEach(async () => {
  await Promise.all(stores.splice(0).map((s) => s.close()))
})

/** The start of a JPEG of this size, padded to this many bytes. */
function jpeg(width = PICTURE_SIZE, height = PICTURE_SIZE, bytes = 200) {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0])

  head.writeUInt16BE(height, 13)
  head.writeUInt16BE(width, 15)

  return Buffer.concat([head, Buffer.alloc(bytes - head.length)])
}

async function makeProfiles() {
  const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')), DATABASE_URL })
  const store = openAccountStore(cfg)
  const game = makeGame()
  const run = `${process.pid}-${++made}`
  const [me, other] = [`p-me-${run}`, `p-other-${run}`]

  stores.push(store)
  await store.open()

  for (const id of [me, other])
    await store.add({ id, name: id, key: id, email: null, password: null, recovery: null })

  const leaderboard = new Leaderboard(game, new Accounts(store), store.profiles)
  const profiles = new Profiles({ game, views: new Views(game, cfg), leaderboard, ties: store.fellows, store: store.profiles })

  return { cfg, store, game, profiles, me, other }
}

describe('public profiles', () => {
  it('show a bio, a place and who someone watches over, a page at a time', async () => {
    const { game, profiles, me, other } = await makeProfiles()
    const { sol } = game.w.people

    for (let i = 0; i < PROFILE_PEOPLE + 1; i++) game.w.people[`x${i}`] = { ...sol!, id: `x${i}`, handler: other }

    game.w.people.x0!.thought = 'zanzibar'
    await profiles.setBio(other, '  Here for\n the   boats ')

    const profile = await profiles.view(me, other.toUpperCase(), 0)

    expect(profile).toMatchObject({ name: other, yours: false, bio: 'Here for the boats', picture: null, tie: 'none' })
    expect(profile).toMatchObject({ place: 1, living: PROFILE_PEOPLE + 1, page: 0, pages: 2 })
    expect(profile.people).toHaveLength(PROFILE_PEOPLE)
    expect((await profiles.view(me, other, 9)).people).toHaveLength(1)
    expect(JSON.stringify(profile)).not.toContain('zanzibar')
  })

  it('say when they’re your own, and when nobody has that name', async () => {
    const { profiles, me } = await makeProfiles()

    expect(await profiles.view(me, me, 0)).toMatchObject({ yours: true, place: null, people: [] })
    await expect(profiles.view(me, 'nobody at all', 0)).rejects.toThrow('can’t find')
  })

  it('keep bios short', async () => {
    const { profiles, me } = await makeProfiles()

    await expect(profiles.setBio(me, 'x'.repeat(BIO_MAX + 1))).rejects.toThrow(`${BIO_MAX}`)
  })

  it('give every new picture its own address, and take the old one down', async () => {
    const { store, profiles, me } = await makeProfiles()

    await profiles.setBio(me, 'Still here')
    await profiles.setPicture(me, jpeg().toString('base64'))

    const first = (await profiles.view(me, me, 0)).picture!

    expect(await profiles.picture(first)).toEqual(jpeg())
    expect(await store.profiles.picturesOf([me])).toEqual(new Map([[me, first]]))

    await profiles.setPicture(me, jpeg().toString('base64'))
    expect((await profiles.view(me, me, 0)).picture).not.toBe(first)
    expect(await profiles.picture(first)).toBeNull()

    await profiles.setPicture(me, null)
    expect(await profiles.view(me, me, 0)).toMatchObject({ picture: null, bio: 'Still here' })
  })

  it('only take small square JPEGs', async () => {
    const { profiles, me } = await makeProfiles()
    const wrong = [
      jpeg(60_000, 60_000),
      jpeg(PICTURE_SIZE, PICTURE_SIZE, PICTURE_MAX + 1),
      Buffer.from('<svg onload="alert(1)">'),
      Buffer.alloc(0),
    ]

    for (const bytes of wrong) await expect(profiles.setPicture(me, bytes.toString('base64'))).rejects.toThrow('can’t use')
    await expect(profiles.setPicture(me, 5)).rejects.toThrow('can’t use')
  })

  it('are still there after a restart', async () => {
    const { cfg, profiles, me } = await makeProfiles()

    await profiles.setBio(me, 'Back again')

    const again = openAccountStore(cfg)

    stores.push(again)
    await again.open()
    expect(await again.profiles.get(me)).toEqual({ bio: 'Back again', picture: null })
  })
})

describe('the size of a JPEG', () => {
  it('comes from its header, and broken ones don’t have one', () => {
    expect(sizeOfJpeg(jpeg(160, 90))).toEqual({ width: 160, height: 90 })
    expect(sizeOfJpeg(jpeg().subarray(0, 12))).toBeNull()
    expect(sizeOfJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0, 0, 0, 0, 0]))).toBeNull()
  })
})
