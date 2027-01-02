import { LEADERS_PER_PAGE, YEAR, standingAt } from '@singularity/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { Leaderboard } from '../src/models/handlers/leaderboard.ts'
import { ME, makeGame } from './fake.ts'

/** A city where these handlers watch over people with these standings. */
async function makeBoard(handlers: Record<string, number[]>) {
  const store = openAccountStore(readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')) }))
  const game = makeGame()
  const { sol } = game.w.people

  await store.open()

  for (const [id, scores] of Object.entries(handlers)) {
    await store.add({ id, name: `Name of ${id}`, key: id, email: `${id}@example.com`, password: null, recovery: null })

    scores.forEach((score, i) => {
      const standing = { score, id: standingAt(score).id }

      game.w.people[`${id}${i}`] = { ...sol!, id: `${id}${i}`, name: `${id} ${i}`, handler: id, standing }
    })
  }

  const board = new Leaderboard(game, new Accounts(store), store.profiles)

  return { game, page: (page: unknown = 0) => board.page(ME, page) }
}

describe('the leaderboard', () => {
  it('goes by average standing, not by how many characters someone has', async () => {
    const { page } = await makeBoard({ [ME]: [70, 50, 48], one: [80], many: [52, 52, 52, 52] })
    const { leaders, yours, handlers } = await page()

    expect(leaders.map((l) => [l.place, l.name])).toEqual([
      [1, 'Name of one'],
      [2, `Name of ${ME}`],
      [3, 'Name of many'],
    ])
    expect(leaders[1]).toMatchObject({ yours: true, standing: 'ordinary', best: `${ME} 0`, living: 3 })
    expect({ yours, handlers }).toEqual({ yours: 2, handlers: 3 })
  })

  it('leaves out the dead, and children who aren’t judged yet', async () => {
    const { game, page } = await makeBoard({ [ME]: [90], other: [20, 60] })

    game.w.people.other0!.alive = false
    game.w.people[`${ME}0`]!.born = game.w.time - 5 * YEAR

    const { leaders, yours } = await page()

    expect(leaders).toMatchObject([{ name: 'Name of other', standing: 'respected', living: 1 }])
    expect(yours).toBeNull()
  })

  it('gives a page at a time, and always says where you are', async () => {
    const others = Array.from({ length: LEADERS_PER_PAGE + 5 }, (_, i) => [`h${i}`, [90 - i]])
    const { page } = await makeBoard({ ...Object.fromEntries(others), [ME]: [10] })
    const [first, last] = [await page(), await page(99)]

    expect(first.leaders).toHaveLength(LEADERS_PER_PAGE)
    expect(first).toMatchObject({ page: 0, pages: 2, yours: LEADERS_PER_PAGE + 6 })
    expect(last.page).toBe(1)
    expect(last.leaders.map((l) => l.place)).toEqual([21, 22, 23, 24, 25, 26])
    expect((await page('x')).page).toBe(0)
  })

  it('never gives away exact scores, emails or the ids of handlers', async () => {
    const { page } = await makeBoard({ other: [61.234] })
    const [leader] = (await page()).leaders

    expect(Object.keys(leader!).sort()).toEqual(['best', 'living', 'name', 'picture', 'place', 'standing', 'yours'])
    expect(JSON.stringify(leader)).not.toMatch(/61\.2|@/)
  })
})
