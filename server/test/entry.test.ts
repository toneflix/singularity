import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { Doorway } from '../src/services/signin/doorway.ts'
import type { Letter } from '../src/services/mail/letters.ts'
import { openMailer } from '../src/services/mail/mailer.ts'
import { openServices } from '../src/services/signin/services.ts'

const SITE = 'https://play.example'
const PASSWORD = 'correct horse battery'
const SERVICES = {
  GOOGLE_CLIENT_ID: 'gid',
  GOOGLE_CLIENT_SECRET: 'gsecret',
  KWEELA_CLIENT_ID: 'kid',
  KWEELA_CLIENT_SECRET: 'ksecret',
  ALLOWED_ORIGINS: SITE,
  PUBLIC_URL: 'https://world.example',
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

afterEach(() => vi.unstubAllGlobals())

async function setUp() {
  const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')), ...SERVICES })
  const store = openAccountStore(cfg)
  const post: { to: string; letter: Letter }[] = []

  await store.open()

  const accounts = new Accounts(store, {
    mailer: { send: async (to, letter) => void post.push({ to, letter }) },
    doorway: new Doorway(openServices(cfg), cfg.publicUrl, cfg.allowedOrigins),
  })

  const enter = async (m: Parameters<Accounts['enter']>[0], from = 'here') =>
    (await accounts.enter(m, from, SITE)).answer
  const digits = () => /\d{4} \d{4}/.exec(post.at(-1)!.letter.text)?.[0] ?? ''

  const signUp = async (name: string, email: string) => {
    const sent = await enter({ t: 'signup', name, email, password: PASSWORD, code: '', adult: true })

    return sent.t === 'sent' ? sent.ticket : ''
  }

  /** Leaves for somewhere else and comes back as whoever `profile` says. */
  const visit = async (service: 'google' | 'kweela', profile: object) => {
    const go = await enter({ t: 'leave', service })

    if (go.t !== 'go') throw new Error('went nowhere')

    const asked: { url: string; body: URLSearchParams }[] = []

    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (init.method !== 'POST') return answer(profile)
      asked.push({ url, body: init.body as URLSearchParams })

      return answer({ access_token: 'token' })
    })

    const url = new URL(go.url)
    const back = await accounts.back(service, new URLSearchParams({ state: url.searchParams.get('state')!, code: 'c' }))

    return { url, asked, back: back!, key: go.key, ticket: back!.split('#arrive=')[1]! }
  }

  return { accounts, store, enter, post, digits, signUp, visit }
}

describe('signing up by email', () => {
  it('creates the account only once the emailed code is typed in', async () => {
    const { enter, post, digits, signUp } = await setUp()
    const ticket = await signUp('Legacy', ' Legacy@Example.com ')

    expect(post[0]!.to).toBe('legacy@example.com')
    await expect(enter({ t: 'signin', name: 'Legacy', password: PASSWORD })).rejects.toThrow(/doesn’t match/)
    await expect(enter({ t: 'confirm', ticket, digits: '0' })).rejects.toThrow(/isn’t right/)
    expect(await enter({ t: 'confirm', ticket, digits: digits() })).toMatchObject({
      t: 'pass',
      pass: { recovery: null },
    })
    expect(await enter({ t: 'signin', name: 'LEGACY@example.com', password: PASSWORD })).toMatchObject({ t: 'pass' })
  })
  it('stops a code after five wrong guesses', async () => {
    const { enter, digits, signUp } = await setUp()
    const ticket = await signUp('Legacy', 'a@example.com')

    for (let i = 0; i < 5; i++)
      await expect(enter({ t: 'confirm', ticket, digits: 'no' }, `from ${i}`)).rejects.toThrow(/isn’t right/)

    await expect(enter({ t: 'confirm', ticket, digits: digits() })).rejects.toThrow(/run out/)
  })
  it('tells only the owner of an address that it already has an account', async () => {
    const { enter, post, digits, signUp } = await setUp()

    await enter({ t: 'confirm', ticket: await signUp('Legacy', 'a@example.com'), digits: digits() })

    const ticket = await signUp('Other', 'a@example.com')

    expect(ticket).toHaveLength(43)
    expect(post.at(-1)!.letter.subject).toMatch(/already have/)
    await expect(enter({ t: 'confirm', ticket, digits: '12345678' })).rejects.toThrow(/isn’t right/)
  })
  it.each(['nope', 'a@b', 'a@b.com, c@d.com', 'a b@c.com', '"x"@c.com', 'a@c.com\r\nBcc: d@e.com'])(
    'turns away %j as an address',
    async (email) => {
      const { signUp, post } = await setUp()

      await expect(signUp('Legacy', email)).rejects.toThrow(/doesn’t look right/)
      expect(post).toEqual([])
    },
  )
  it('sends at most three emails to one address in ten minutes', async () => {
    const { enter, post, digits, signUp } = await setUp()

    await enter({ t: 'confirm', ticket: await signUp('Legacy', 'a@example.com'), digits: digits() })
    for (const from of ['x', 'y']) await enter({ t: 'forgot', email: 'a@example.com' }, from)
    await expect(enter({ t: 'forgot', email: 'a@example.com' }, 'z')).rejects.toThrow(/just sent/)
    expect(post).toHaveLength(3)
  })
})

describe('a forgotten password', () => {
  it('can be changed with an emailed code, once', async () => {
    const { accounts, enter, digits, signUp } = await setUp()
    const first = await enter({ t: 'confirm', ticket: await signUp('Legacy', 'a@example.com'), digits: digits() })
    const sent = await enter({ t: 'forgot', email: 'a@example.com' })
    const change = {
      t: 'reset',
      ticket: (sent as { ticket: string }).ticket,
      digits: digits(),
      password: 'a new password',
    } as const

    expect(await enter(change)).toMatchObject({ t: 'pass' })
    expect(await accounts.resume((first as { pass: { token: string } }).pass.token)).toBeNull()
    await expect(enter(change)).rejects.toThrow(/run out/)
    await expect(enter({ t: 'signin', name: 'Legacy', password: PASSWORD })).rejects.toThrow(/doesn’t match/)
    await enter({ t: 'signin', name: 'Legacy', password: 'a new password' })
  })
  it('gives nothing away about an address with no account', async () => {
    const { enter, post } = await setUp()

    expect(await enter({ t: 'forgot', email: 'nobody@example.com' })).toMatchObject({ t: 'sent' })
    expect(post).toEqual([])
  })
})

describe('signing in somewhere else', () => {
  const ada = { sub: '1', given_name: 'Ada', email: 'ada@gmail.com', email_verified: true }

  it('asks a newcomer for a name, then remembers them', async () => {
    const { enter, visit } = await setUp()
    const { url, asked, back, ticket, key } = await visit('google', ada)

    expect(url.origin).toBe('https://accounts.google.com')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'gid',
      redirect_uri: 'https://world.example/auth/google/callback',
      code_challenge_method: 'S256',
    })
    expect(asked[0]!.body.get('code_verifier')).toHaveLength(43)
    expect(back.startsWith(`${SITE}/#arrive=`)).toBe(true)
    expect(await enter({ t: 'arrive', ticket, key })).toEqual({ t: 'newcomer', service: 'google', name: 'Ada' })

    const join = { t: 'join', ticket, key, name: 'Ada', code: '', adult: true } as const

    await expect(enter({ ...join, adult: false })).rejects.toThrow(/18/)
    expect(await enter(join)).toMatchObject({ t: 'pass', pass: { name: 'Ada' } })
    await expect(enter(join)).rejects.toThrow(/too long/)

    const again = await visit('google', ada)

    expect(await enter({ t: 'arrive', ticket: again.ticket, key: again.key })).toMatchObject({ t: 'pass' })
  })
  it('only lets in the browser that left', async () => {
    const { enter, visit } = await setUp()
    const [mine, theirs] = [await visit('google', ada), await visit('google', ada)]

    await expect(enter({ t: 'arrive', ticket: mine.ticket, key: theirs.key })).rejects.toThrow(/too long/)
  })
  it('knows a Gmail address that signed up by email, and any other address Google has checked', async () => {
    const { enter, digits, signUp, visit } = await setUp()

    await enter({ t: 'confirm', ticket: await signUp('Ada', 'ada@gmail.com'), digits: digits() })
    await enter({ t: 'confirm', ticket: await signUp('Bobo', 'bo@example.com'), digits: digits() })

    const gmail = await visit('google', ada)

    expect(await enter({ t: 'arrive', ...gmail })).toMatchObject({ t: 'pass', pass: { name: 'Ada' } })

    const other = await visit('google', { ...ada, sub: '2', email: 'bo@example.com' })

    expect(await enter({ t: 'arrive', ...other })).toMatchObject({ t: 'pass', pass: { name: 'Bobo' } })

    const unsure = await visit('google', { ...ada, sub: '3', email_verified: false })

    expect(await enter({ t: 'arrive', ...unsure })).toMatchObject({ t: 'newcomer' })
  })
  it('meets people from Kweela', async () => {
    const { enter, visit } = await setUp()
    const { url, asked, ticket, key } = await visit('kweela', { data: { id: 'k1', username: 'amara' } })

    expect(url.href).toContain('https://kweela.com/oauth/authorize?')
    expect(url.searchParams.get('scope')).toBe('profile:read email:read')
    expect(asked[0]!.url).toBe('https://staging.kweela.com/api/v1/oauth/token')
    expect(await enter({ t: 'arrive', ticket, key })).toEqual({ t: 'newcomer', service: 'kweela', name: 'amara' })
  })
  it('lets one account use a password, Google and Kweela, and tells its owner', async () => {
    const { accounts, store, enter, post, digits, signUp, visit } = await setUp()

    await enter({ t: 'confirm', ticket: await signUp('Ada', 'ada@gmail.com'), digits: digits() })
    await enter({ t: 'arrive', ...(await visit('google', ada)) })

    const amara = { data: { id: 'k1', username: 'amara', email: 'ADA@gmail.com' } }

    expect(await enter({ t: 'arrive', ...(await visit('kweela', amara)) })).toMatchObject({ pass: { name: 'Ada' } })
    expect(post.at(-1)).toMatchObject({ to: 'ada@gmail.com', letter: { subject: 'You can now sign in with Kweela' } })
    await enter({ t: 'signin', name: 'Ada', password: PASSWORD })

    const { id } = (await store.find('ada'))!

    expect(await accounts.methods(id)).toMatchObject({ password: true, services: ['google', 'kweela'] })
  })
  it('connects and removes ways in, but never the last one', async () => {
    const { accounts, store, enter, visit } = await setUp()
    const first = await visit('kweela', { data: { id: 'k1', username: 'amara', email: null } })

    await enter({ t: 'join', ...first, name: 'Amara', code: '', adult: true })

    const { id } = (await store.find('amara'))!

    await expect(accounts.disconnect(id, 'kweela')).rejects.toThrow(/only way in/)

    const google = await visit('google', ada)

    await accounts.connect(id, google.ticket, google.key)
    expect(await accounts.methods(id)).toMatchObject({ email: 'ada@gmail.com', services: ['kweela', 'google'] })

    const second = await visit('google', { ...ada, sub: '9', email: 'x@gmail.com' })

    await expect(accounts.connect(id, second.ticket, second.key)).rejects.toThrow(/different Google/)

    const taken = await visit('google', ada)

    await expect(accounts.connect('someone else', taken.ticket, taken.key)).rejects.toThrow(/another handler/)
    await accounts.disconnect(id, 'kweela')
    expect((await accounts.methods(id)).services).toEqual(['google'])
  })
  it('brings people back when they change their mind, and nobody it wasn’t expecting', async () => {
    const { accounts, enter } = await setUp()
    const go = (await enter({ t: 'leave', service: 'google' })) as { url: string }
    const state = new URL(go.url).searchParams.get('state')!
    const no = new URLSearchParams({ state, error: 'access_denied' })

    expect(await accounts.back('google', no)).toBe(`${SITE}/#sign-in=cancelled`)
    expect(await accounts.back('google', no)).toBeNull()
    await expect(accounts.enter({ t: 'leave', service: 'google' }, 'here', 'https://evil.example')).rejects.toThrow(
      /website/,
    )
  })
})

describe('sending email', () => {
  const letter = { subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' }
  const from = { MAIL_FROM: 'Kin Singularity <hi@example.com>' }

  it('goes through Resend', async () => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => answer({ id: '1' }))

    vi.stubGlobal('fetch', fetched)
    await openMailer(readConfig({ ...from, MAIL_PROVIDER: 'resend', RESEND_API_KEY: 'key' }).mail)!.send(
      'a@b.com',
      letter,
    )

    const [url, init] = fetched.mock.calls[0]!

    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({ authorization: 'Bearer key' })
    expect(JSON.parse(String(init.body))).toEqual({
      ...letter,
      from: '"Kin Singularity" <hi@example.com>',
      to: ['a@b.com'],
    })
  })
  it('goes through SendPulse', async () => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => answer({ result: true, id: '1' }))

    vi.stubGlobal('fetch', fetched)

    const { mail } = readConfig({ ...from, MAIL_PROVIDER: 'sendpulse', SENDPULSE_API_KEY: 'key' })

    await openMailer(mail)!.send('a@b.com', letter)

    const [url, init] = fetched.mock.calls[0]!
    const { email } = JSON.parse(String(init.body)) as { email: { to: unknown; from: unknown; html: string } }

    expect(url).toBe('https://api.sendpulse.com/smtp/emails')
    expect(email).toMatchObject({
      from: { name: 'Kin Singularity', email: 'hi@example.com' },
      to: [{ email: 'a@b.com' }],
    })
    expect(Buffer.from(email.html, 'base64').toString()).toBe(letter.html)
  })
  it('goes through SMTP', async () => {
    let heard = ''
    const server = createServer((s) => {
      let data = false

      s.write('220 hi\r\n')
      s.on('data', (d) => {
        heard += d

        if (data && heard.endsWith('\r\n.\r\n')) ((data = false), s.write('250 ok\r\n'))
        else if (!data && /^DATA/im.test(String(d))) ((data = true), s.write('354 go\r\n'))
        else if (!data) s.write(/^QUIT/i.test(String(d)) ? '221 bye\r\n' : '250 ok\r\n')
      })
    })

    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))

    const SMTP_PORT = String((server.address() as { port: number }).port)
    const { mail } = readConfig({ ...from, MAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT })

    await openMailer(mail)!.send('a@b.com', letter)
    server.close()
    expect(heard).toMatch(/RCPT TO:<a@b\.com>[^]*Subject: Hi/)
  })
  it('says sorry when it can’t be sent, and explains missing settings', async () => {
    vi.stubGlobal('fetch', async () => answer({ message: 'bad key' }, 401))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { mail } = readConfig({ ...from, MAIL_PROVIDER: 'resend', RESEND_API_KEY: 'key' })

    await expect(openMailer(mail)!.send('a@b.com', letter)).rejects.toThrow(/couldn’t send/)
    expect(() => readConfig({ ...from, MAIL_PROVIDER: 'resend' })).toThrow(/RESEND_API_KEY/)
    expect(() => readConfig({ GOOGLE_CLIENT_ID: 'x' })).toThrow(/GOOGLE_CLIENT_SECRET/)
    expect(() =>
      readConfig({ ...SERVICES, ALLOWED_ORIGINS: '', NODE_ENV: 'production', ACCESS_CODE: '12345678' }),
    ).toThrow(/ALLOWED_ORIGINS/)
  })
})
