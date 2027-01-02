import {
  DOORS,
  PLAIN_LOOK,
  PLAIN_OUTFIT,
  START_CONTENT,
  sketch,
  toMarkdown,
  type Entry,
  type EntryAnswer,
  type FromClient,
  type FromServer,
  type NewLife,
  type Pass,
} from '@singularity/shared'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { Memberships } from '../src/models/payments/memberships.ts'
import { Plans } from '../src/models/payments/plans.ts'
import { GameServer } from '../src/http/server.ts'
import type { Store } from '../src/models/game/store.ts'
import { makeGame } from './fake.ts'

const store = { older: async () => [] } as unknown as Store
const PASSWORD = 'correct horse battery'
let stops: (() => void)[] = []

afterEach(() => {
  stops.forEach((stop) => stop())
  stops = []
})

async function serve(env: Record<string, string> = {}) {
  const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')), ...env })
  const s = new GameServer({ ...cfg, port: 0 })
  const accounts = openAccountStore(cfg)
  const plans = new Plans(accounts.plans)
  const memberships = new Memberships(plans, accounts.plans)
  const game = makeGame(env, {}, undefined, memberships)

  await accounts.open()
  await plans.open()
  await s.listen()
  s.start(game, store, new Accounts(accounts, { accessCode: cfg.accessCode }), plans, memberships)
  stops.push(() => s.close())

  return { port: (s.http.address() as { port: number }).port, game, accounts }
}

async function connect(port: number, headers = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers })
  const got: FromServer[] = []

  ws.on('message', (d) => got.push(JSON.parse(String(d))))

  const opened = await new Promise<boolean>((r) => (ws.on('open', () => r(true)), ws.on('error', () => r(false))))
  const ask = async (m: FromClient) => {
    const n = got.length

    ws.send(JSON.stringify(m))

    while (got.length === n && ws.readyState === 1) await new Promise((r) => setTimeout(r, 5))

    return got[n]
  }

  return { ws, ask, opened, got }
}

const signup = (name: string, some = {}) =>
  ({ t: 'signup', name, email: '', password: PASSWORD, code: '', adult: true, ...some }) as const satisfies FromClient

async function enter(port: number, m: Entry): Promise<Pass> {
  const { ws, ask } = await connect(port)
  const answer = await ask(m)

  ws.close()
  if (answer?.t !== 'pass') throw new Error(answer?.t === 'denied' ? answer.reason : 'no answer')

  return answer.pass
}

/** Signs someone up and lets them into the world. */
async function arrive(port: number, name: string) {
  const pass = await enter(port, signup(name))
  const line = await connect(port)
  const welcome = await line.ask({ t: 'hello', token: pass.token })

  return { ...line, pass, welcome }
}

describe('accounts', () => {
  it('needs the access code, an adult and a name nobody has', async () => {
    const { port } = await serve({ ACCESS_CODE: 'open sesame' })
    const ok = { code: 'open sesame' }

    await expect(enter(port, signup('Legacy'))).rejects.toThrow(/access code/)
    await expect(enter(port, signup('Legacy', { ...ok, adult: false }))).rejects.toThrow(/18/)
    await expect(enter(port, signup('Legacy', { ...ok, password: 'short' }))).rejects.toThrow(/at least/)
    await expect(enter(port, signup('<b>', ok))).rejects.toThrow(/Pick a name/)
    expect(await enter(port, signup('Legacy', ok))).toMatchObject({ name: 'Legacy', token: /^.{43}$/, recovery: /-/ })
    await expect(enter(port, signup(' LEGACY ', ok))).rejects.toThrow(/already has that name/)
  })
  it('asks for an access code only when one is set', async () => {
    const open = await serve()
    const closed = await serve({ ACCESS_CODE: 'open sesame' })
    const ways = async (port: number) => (await connect(port)).ask({ t: 'ways' })

    expect(await ways(open.port)).toMatchObject({ ways: { code: false } })
    expect(await ways(closed.port)).toMatchObject({ ways: { code: true } })
    expect(await enter(open.port, signup('Legacy', { code: '' }))).toMatchObject({ name: 'Legacy' })
  })
  it('shows the plans on offer to people without an account', async () => {
    const { port } = await serve()
    const { ask } = await connect(port)

    expect(await ask({ t: 'offers' })).toMatchObject({
      t: 'offers',
      plans: [{ id: 'free', price: 0 }, { id: 'household' }, { id: 'family' }],
    })
  })
  it('signs in with the right password only, and gives up after too many tries', async () => {
    const { port } = await serve()

    await enter(port, signup('Legacy'))
    expect(await enter(port, { t: 'signin', name: 'legacy', password: PASSWORD })).toMatchObject({ recovery: null })
    await expect(enter(port, { t: 'signin', name: 'nobody', password: PASSWORD })).rejects.toThrow(/don’t match/)

    for (let i = 0; i < 8; i++)
      await expect(enter(port, { t: 'signin', name: 'Legacy', password: `wrong ${i}` })).rejects.toThrow(/don’t match/)

    await expect(enter(port, { t: 'signin', name: 'Legacy', password: PASSWORD })).rejects.toThrow(/too many/)
  })
  it('does nothing for someone who hasn’t signed in', async () => {
    const { port } = await serve()
    const { ask, ws } = await connect(port)

    expect(await ask({ t: 'hello', token: 'x'.repeat(43) })).toMatchObject({ t: 'denied' })
    expect(await ask({ t: 'open', id: 'ada' })).toBeUndefined()
    expect(ws.readyState).not.toBe(1)
  })
  it('signs out for good', async () => {
    const { port } = await serve()
    const { ask, pass } = await arrive(port, 'Legacy')

    expect(await ask({ t: 'signout' })).toBeUndefined()
    expect(await (await connect(port)).ask({ t: 'hello', token: pass.token })).toMatchObject({ t: 'denied' })
  })
  it('lets someone back in with a recovery code, once, and signs out everywhere else', async () => {
    const { port } = await serve()
    const { ws, pass } = await arrive(port, 'Legacy')
    const closed = new Promise((r) => ws.on('close', r))
    const back = { t: 'recover', name: 'Legacy', password: 'a brand new password' } as const
    const typed = pass.recovery!.toLowerCase().replaceAll('-', ' ')

    await expect(enter(port, { ...back, recovery: 'AAAA' })).rejects.toThrow(/don’t match/)
    expect((await enter(port, { ...back, recovery: typed })).recovery).not.toBe(pass.recovery)
    await closed
    await expect(enter(port, { ...back, recovery: typed })).rejects.toThrow(/don’t match/)
    await expect(enter(port, { t: 'signin', name: 'Legacy', password: PASSWORD })).rejects.toThrow(/don’t match/)
    await enter(port, { t: 'signin', name: 'Legacy', password: back.password })
  })
  it('keeps accounts after a restart, and never writes a password or token down', async () => {
    const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')) })
    const first = openAccountStore(cfg)

    await first.open()

    const { answer } = await new Accounts(first).enter(signup('Legacy'), 'here')
    const { pass } = answer as Extract<EntryAnswer, { t: 'pass' }>
    const again = openAccountStore(cfg)

    await again.open()
    expect(await new Accounts(again).resume(pass.token)).toMatchObject({ name: 'Legacy' })

    const written = await readFile(join(cfg.dataDir, 'handlers.json'), 'utf8')

    for (const secret of [PASSWORD, pass.token, pass.recovery!]) expect(written).not.toContain(secret)
  })
})

describe('playing', () => {
  it('shows a person, and explains when something can’t be done', async () => {
    const { port } = await serve()
    const { ask, welcome } = await arrive(port, 'Legacy')

    expect(welcome).toMatchObject({ world: 'Saltmere', handler: 'Legacy', city: { handlerCash: 5000, slots: 1 } })
    expect(await ask({ t: 'gift', id: 'ada', amount: 5 })).toMatchObject({ t: 'sorry', message: /isn’t one of your/ })
    expect(await ask({ t: 'claim', id: 'sami' })).toMatchObject({ t: 'done' })
    expect(await ask({ t: 'gift', id: 'sami', amount: 5 })).toMatchObject({ t: 'sorry', message: /too young/ })
  })
  it('sends the people near where someone’s looking, and names anyone they ask about', async () => {
    const { port, game } = await serve()

    for (const p of Object.values(game.w.people)) p.place = p.id === 'sami' ? 'chapel' : 'square'

    const { ask, welcome } = await arrive(port, 'Legacy')

    expect(welcome).toMatchObject({ t: 'welcome', crowd: { people: [], rest: { chapel: 1 } } })

    const far = await ask({ t: 'look', x: 0, z: 0, far: 260, find: 'sami' })

    expect(far).toMatchObject({ t: 'view', crowd: { people: [{ id: 'sami' }] } })

    const near = await ask({ t: 'look', ...DOORS.square, far: 20, find: null })

    expect(near).toMatchObject({ t: 'view', crowd: { rest: {} } })
    if (near?.t === 'view') expect(near.crowd.people.map((p) => p.id)).toContain('ada')

    expect(await ask({ t: 'who', ids: ['ada', 'nobody', 'constructor'] })).toMatchObject({
      t: 'who',
      people: [{ id: 'ada' }],
    })
  })
  it('keeps what a handler wants to see, and tells their other devices', async () => {
    const { port } = await serve()
    const { ask, welcome, pass } = await arrive(port, 'Legacy')
    const other = await connect(port)
    const content = { violence: 'off', swearing: 'mild', slurs: 'hidden', harm: 'skip' } as const

    expect(welcome).toMatchObject({ content: START_CONTENT })
    await other.ask({ t: 'hello', token: pass.token })
    expect(await ask({ t: 'content', content: {} as never })).toMatchObject({ t: 'sorry', message: /choices/ })
    await ask({ t: 'content', content })
    await expect.poll(() => other.got.find((m) => m.t === 'content')).toEqual({ t: 'content', content })

    const back = await connect(port)

    expect(await back.ask({ t: 'hello', token: pass.token })).toMatchObject({ t: 'welcome', content })
  })
  it('tells both handlers when a watch request is sent and accepted', async () => {
    const { port } = await serve()
    const [legacy, kofi] = [await arrive(port, 'Legacy'), await arrive(port, 'Kofi')]
    const ties = (line: typeof kofi) => line.got.filter((m) => m.t === 'ties').at(-1)

    expect(kofi.welcome).toMatchObject({ requests: 0 })
    kofi.ws.send(JSON.stringify({ t: 'claim', id: 'ada' }))
    await expect.poll(() => kofi.got.some((m) => m.t === 'done' && m.what === 'claim')).toBe(true)
    legacy.ws.send(JSON.stringify({ t: 'open', id: 'ada' }))
    legacy.ws.send(JSON.stringify({ t: 'tie', name: 'kofi', act: 'ask' }))
    await expect.poll(() => ties(kofi)).toEqual({ t: 'ties', requests: 1, news: null })
    kofi.ws.send(JSON.stringify({ t: 'tie', name: 'Legacy', act: 'accept' }))
    await expect.poll(() => ties(legacy)).toMatchObject({ requests: 0, news: 'Kofi said yes. You’re Fellow Watchers now.' })
    await expect
      .poll(() => legacy.got.filter((m) => m.t === 'watcher').at(-1))
      .toEqual({ t: 'watcher', of: 'ada', watcher: { name: 'Kofi', picture: null, tie: 'fellow', living: ['ada'] } })
  })
  it('creates a character and opens their page', async () => {
    const { port, game } = await serve()
    const { ask, got } = await arrive(port, 'Legacy')
    const life = {
      name: 'Zuri',
      surname: 'Bell',
      pronoun: 'she',
      age: 30,
      tribe: null,
      look: PLAIN_LOOK,
      outfit: PLAIN_OUTFIT,
      guardian: null,
      ties: [],
      preset: 'rebel',
      markdown: toMarkdown('Zuri', { sections: sketch('rebel', 30) }),
      home: 'hill_flats',
      skills: [],
      bank: 0,
      cash: 0,
      trust: null,
    } as const satisfies NewLife

    expect(await ask({ t: 'create', life: null as never })).toMatchObject({ t: 'sorry', message: /missing/ })

    const before = got.length

    await ask({ t: 'create', life })

    const born = got.slice(before).find((m) => m.t === 'born')!

    expect(born.id).toMatch(/^zuri-/)
    expect(game.w.people[born.id]!.handler).toBeTruthy()
  })
  it('turns away other websites when ALLOWED_ORIGINS is set', async () => {
    const { port } = await serve({ ALLOWED_ORIGINS: 'https://play.example' })

    expect((await connect(port, { origin: 'https://evil.example' })).opened).toBe(false)
    expect((await connect(port, { origin: 'https://play.example' })).opened).toBe(true)
  })
})
