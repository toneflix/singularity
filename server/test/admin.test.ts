import {
  ADMIN_ROWS,
  BUNDLES,
  MARKET_COLOURS,
  PERMISSION_NAMES,
  SHOP_COLOURS,
  billingOf,
  endOf,
  type AdminAnswer,
  type AdminAsk,
  type Checkout,
  type PlanDraft,
  type RoleDraft,
} from '@singularity/shared'
import { createHmac } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { Cashier } from '../src/models/payments/cashier.ts'
import { readConfig } from '../src/config.ts'
import { Flutterwave } from '../src/services/payments/flutterwave.ts'
import { Memberships } from '../src/models/payments/memberships.ts'
import { Office } from '../src/models/admin/office.ts'
import { Plans } from '../src/models/payments/plans.ts'
import { Roles } from '../src/models/admin/roles.ts'
import { CLOUD, ME, makeGame } from './fake.ts'

/** Set TEST_DATABASE_URL to an empty database to check Postgres instead of files. */
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? ''
const DAY = 86_400_000
const HASH = 'a secret hash'

async function open(names = ['Kofi', 'Mina'], env = {}) {
  const cfg = readConfig({
    DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')),
    DATABASE_URL,
    ...CLOUD,
    AI_FULL_MODEL: 'better',
    FLUTTERWAVE_PUBLIC_KEY: 'FLWPUBK_TEST-1',
    FLUTTERWAVE_SECRET_KEY: 'FLWSECK_TEST-1',
    FLUTTERWAVE_WEBHOOK_HASH: HASH,
    ...env,
  })
  const accounts = openAccountStore(cfg)
  const add = (id: string, name: string) =>
    accounts.add({ id, name, key: name.toLowerCase(), email: `${name}@x.test`.toLowerCase(), password: null, recovery: null })

  await accounts.open()
  await add(ME, 'Legacy')
  for (const name of names) await add(name, name)
  await accounts.roles.setRole(ME, 'admin')

  const plans = new Plans(accounts.plans)
  const memberships = new Memberships(plans, accounts.plans)
  const game = makeGame({ ...CLOUD, AI_FULL_MODEL: 'better' }, {}, undefined, memberships)
  const cashier = new Cashier(plans, memberships, accounts.plans, new Flutterwave(cfg.flutterwave!), game.parcels)
  const stores = { roles: accounts.roles, plans: accounts.plans, profiles: accounts.profiles }
  const office = new Office({ game, roles: new Roles(accounts.roles), plans, memberships, cashier, stores })

  await plans.open()

  const ask = async <P extends AdminAnswer['page']>(who: string, page: P, m: AdminAsk) => {
    const done = await office.answer(who, m)

    expect(done.answer.page).toBe(page)

    return { ...done, answer: done.answer as Extract<AdminAnswer, { page: P }> }
  }

  return { cfg, accounts, plans, memberships, game, cashier, office, ask }
}

type World = Awaited<ReturnType<typeof open>>

const role = (name: string, permissions: RoleDraft['permissions'] = []): RoleDraft => ({ name, about: '', permissions })

const plan = (some: Partial<PlanDraft> = {}): PlanDraft => ({
  name: 'Street',
  about: '',
  price: 1000,
  currency: 'USD',
  interval: 'month',
  every: 1,
  bulk: [{ cycles: 12, discount: 20, name: '' }],
  perks: { characters: 5, fullMind: true },
  isDefault: false,
  active: true,
  hidden: false,
  highlighted: false,
  sort: 3,
  ...some,
})

afterEach(async () => {
  vi.restoreAllMocks()
  if (!DATABASE_URL) return

  const { default: pg } = await import('pg')
  const db = new pg.Client({ connectionString: DATABASE_URL })

  await db.connect()
  await db.query('truncate handlers, plans, handler_roles, payment_plans cascade')
  await db.end()
})

describe('roles', () => {
  it('starts with the default roles, and only lets admins in', async () => {
    const { office, ask } = await open()
    const { answer } = await ask(ME, 'roles', { do: 'roles' })

    expect(answer.roles.map((r) => [r.slug, r.handlers])).toEqual([
      ['admin', 1],
      ['handler', 2],
      ['manager', 0],
      ['support', 0],
    ])
    expect(await office.allowed(ME)).toEqual(PERMISSION_NAMES)
    expect(await office.allowed('Kofi')).toEqual([])
    await expect(office.answer('Kofi', { do: 'overview' })).rejects.toThrow(/role doesn’t let you/)
    await expect(office.answer(ME, { do: 'toString' } as never)).rejects.toThrow(/role doesn’t let you/)
  })
  it('lets admins make, change and delete roles, but not the built-in ones', async () => {
    const { office, ask } = await open()
    const { answer } = await ask(ME, 'roles', { do: 'saveRole', slug: null, draft: role('Night shift!', ['payments.view']) })

    expect(answer.saved).toBe('night-shift')
    await expect(office.answer(ME, { do: 'saveRole', slug: null, draft: role('night SHIFT') })).rejects.toThrow(/already a role/)
    await office.answer(ME, { do: 'setRole', id: 'Kofi', role: 'night-shift' })
    expect(await office.allowed('Kofi')).toEqual(['payments.view'])
    await office.answer(ME, { do: 'saveRole', slug: 'night-shift', draft: role('Night shift', ['overview.view']) })
    expect(await office.allowed('Kofi')).toEqual(['overview.view'])
    await expect(office.answer(ME, { do: 'removeRole', slug: 'night-shift' })).rejects.toThrow(/still has/)
    await office.answer(ME, { do: 'setRole', id: 'Kofi', role: 'handler' })
    expect((await office.answer(ME, { do: 'removeRole', slug: 'night-shift' })).message).toMatch(/deleted/)
    await expect(office.answer(ME, { do: 'saveRole', slug: 'handler', draft: role('H', ['roles.manage']) })).rejects.toThrow(
      /built in/,
    )
    await expect(office.answer(ME, { do: 'removeRole', slug: 'admin' })).rejects.toThrow(/built in/)
  })
  it('never lets anyone hand out more than they have', async () => {
    const { office, accounts, ask } = await open()

    await office.answer(ME, { do: 'saveRole', slug: null, draft: role('Boss', ['roles.manage', 'handlers.manage']) })
    await accounts.roles.setRole('Kofi', 'boss')

    const no = (m: AdminAsk, why: RegExp) => expect(office.answer('Kofi', m)).rejects.toThrow(why)

    await no({ do: 'saveRole', slug: null, draft: role('Sneaky', ['payments.view']) }, /what you can do yourself/)
    await no({ do: 'saveRole', slug: 'manager', draft: role('Manager') }, /more than you can do/)
    await no({ do: 'setRole', id: 'Mina', role: 'admin' }, /more than yours/)
    await no({ do: 'setRole', id: 'Kofi', role: 'handler' }, /your own account/)
    await no({ do: 'setRole', id: ME, role: 'handler' }, /more than yours/)
    await no({ do: 'suspend', id: ME, on: true }, /more than yours/)
    await no({ do: 'clearProfile', id: ME }, /more than yours/)
    expect((await ask('Kofi', 'handler', { do: 'handler', id: 'Mina' })).answer.file).toMatchObject({
      roles: [{ slug: 'handler' }, { slug: 'boss' }],
      mayManage: true,
      plans: [],
    })
  })
})

describe('looking after handlers', () => {
  it('finds them by name or email, a page at a time', async () => {
    const many = Array.from({ length: ADMIN_ROWS + 2 }, (_, i) => `Sam_${String(i).padStart(2, '0')}`)
    const { ask } = await open([...many, 'Ama'])
    const find = async (some: object) =>
      (await ask(ME, 'handlers', { do: 'handlers', search: '', role: '', suspended: false, after: '', ...some })).answer
        .listing
    const first = await find({ search: 'AM_' })
    const second = await find({ search: 'AM_', after: first.next })

    expect([...first.handlers, ...second.handlers].map((h) => h.name)).toEqual(many)
    expect(second.next).toBeNull()
    expect((await find({ search: 'ama@x' })).handlers).toMatchObject([{ name: 'Ama', role: 'handler', suspended: false }])
    expect((await find({ role: 'admin' })).handlers.map((h) => h.name)).toEqual(['Legacy'])
    expect((await find({ search: '%' })).handlers).toEqual([])
  })
  it('can clear someone’s bio and picture', async () => {
    const { accounts, ask } = await open()

    await accounts.profiles.setBio('Kofi', 'Something nasty')
    expect((await ask(ME, 'handler', { do: 'handler', id: 'Kofi' })).answer.file.bio).toBe('Something nasty')
    expect((await ask(ME, 'handler', { do: 'clearProfile', id: 'Kofi' })).answer.file.bio).toBe('')
    expect(await accounts.profiles.get('Kofi')).toEqual({ bio: '', picture: null })
  })
  it('keeps suspended handlers out until they’re let back in', async () => {
    const { office, accounts } = await open()
    const door = new Accounts(accounts)
    const answer = async (name: string) =>
      (await door.enter({ t: 'signup', name, email: '', password: 'long enough pass', code: '', adult: true }, name)).answer
    const pass = await answer('Nia')

    if (pass.t !== 'pass') throw new Error('no pass')

    const nia = (await door.resume(pass.pass.token))!
    const signIn = () => door.enter({ t: 'signin', name: 'Nia', password: 'long enough pass' }, 'here')

    expect(await office.answer(ME, { do: 'suspend', id: nia.id, on: true })).toMatchObject({ dismiss: nia.id })
    expect(await door.resume(pass.pass.token)).toBeNull()
    await expect(signIn()).rejects.toThrow(/suspended/)
    await office.answer(ME, { do: 'suspend', id: nia.id, on: false })
    expect((await signIn()).answer.t).toBe('pass')
  })
})

describe('plans', () => {
  it('works out longer periods and discounts', () => {
    const [monthly, yearly] = billingOf(plan())

    expect(monthly).toEqual({ cycles: 1, discount: 0, label: 'Monthly', price: 1000, saved: 0 })
    expect(yearly).toEqual({ cycles: 12, discount: 20, label: 'Yearly', price: 9600, saved: 2400 })
    expect(new Date(endOf(plan(), Date.UTC(2027, 0, 31))).toISOString()).toMatch(/^2027-02-28/)
    expect(new Date(endOf(plan(), Date.UTC(2027, 0, 31), 12)).toISOString()).toMatch(/^2028-01-31/)
  })
  it('starts with the default plans, and keeps exactly one default and one highlighted', async () => {
    const { office, plans, ask } = await open()

    expect(plans.all.map((p) => p.id)).toEqual(['free', 'household', 'family'])

    const { answer } = await ask(ME, 'plans', { do: 'savePlan', id: null, draft: plan({ highlighted: true }) })

    expect(answer.saved).toBe('street')
    expect(answer.plans.filter((p) => p.highlighted).map((p) => p.id)).toEqual(['street'])
    await office.answer(ME, {
      do: 'savePlan',
      id: null,
      draft: plan({ name: 'Starter', price: 0, bulk: [], isDefault: true }),
    })
    expect(plans.all.filter((p) => p.isDefault).map((p) => p.id)).toEqual(['starter'])
    await plans.open()
    expect(plans.all).toHaveLength(5)
  })
  it('refuses plans that can’t be sold', async () => {
    const { office } = await open()
    const no = (some: object, why: RegExp, id: string | null = null) =>
      expect(office.answer(ME, { do: 'savePlan', id, draft: plan(some) })).rejects.toThrow(why)

    await no({ name: ' ' }, /name/)
    await no({ price: 10.5 }, /price/)
    await no({ price: 50 }, /least/)
    await no({ price: 0 }, /Set a price/)
    await no({ currency: 'EUR' }, /currency/)
    await no({ bulk: [{ cycles: 24, discount: 0, name: '' }] }, /up to a year/)
    await no({ bulk: [3, 3].map((cycles) => ({ cycles, discount: 5, name: '' })) }, /same length/)
    await no({ bulk: [{ cycles: 3, discount: 95, name: '' }] }, /discount/)
    await no({ name: 'Free', price: 0 }, /default one instead/, 'free')
    await expect(office.answer(ME, { do: 'removePlan', id: 'free' })).rejects.toThrow(/can’t be deleted/)
  })
  it('deletes a plan nobody has had, and only stops offering the others', async () => {
    const { office, plans } = await open()

    await office.answer(ME, { do: 'give', id: 'Kofi', plan: 'family', cycles: 1 })
    expect((await office.answer(ME, { do: 'removePlan', id: 'household' })).message).toMatch(/is deleted/)
    expect((await office.answer(ME, { do: 'removePlan', id: 'family' })).message).toMatch(/no longer on offer/)
    expect(plans.offered.map((p) => p.id)).toEqual(['free'])
    expect(plans.find('family')).toMatchObject({ active: false })
  })
  it('decides how many characters a handler can have, and which mind they think with', async () => {
    const { office, memberships, game } = await open()
    const { ada, tomas } = game.w.people
    const minds = () => [ada!, tomas!].map((p) => game.mindOf(p))

    game.greet('Kofi')
    game.claim('Kofi', 'ada')
    expect(() => game.claim('Kofi', 'tomas')).toThrow(/lets you watch over 1 character at once/)
    expect(minds()).toEqual(['basic', 'basic'])
    await office.answer(ME, { do: 'give', id: 'Kofi', plan: 'household', cycles: 2 })
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'household' }, from: 'given', ending: true })
    game.claim('Kofi', 'tomas')
    expect(minds()).toEqual(['full', 'full'])
    await office.answer(ME, { do: 'savePlan', id: 'household', draft: plan({ perks: { characters: 1, fullMind: true } }) })
    expect(minds().sort()).toEqual(['basic', 'full'])

    const over = Date.now() + 70 * DAY

    vi.spyOn(Date, 'now').mockReturnValue(over)
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'free' }, from: 'default' })
    expect(minds()).toEqual(['basic', 'basic'])
  })
})

interface FakeCharge {
  id: number
  reference: string
  email: string
  amount: number
  currency: string
  status: 'successful' | 'failed' | 'pending'
  at: number
}

interface FakeSubscription {
  id: number
  plan: number
  status: 'active' | 'cancelled'
  first: FakeCharge
}

/** Stands in for Flutterwave's API, and signs messages the way Flutterwave does. */
function fakeFlutterwave({ cashier }: World) {
  const asked: { method: string; path: string; query: URLSearchParams; body: any }[] = []
  /** Every try, oldest first. */
  const charges: FakeCharge[] = []
  const refunds: { flw_ref: string; amount_refunded: number; status: string }[] = []
  const paymentPlans: { id: number; name: string; amount: number; currency: string; interval: string }[] = []
  const subscriptions: FakeSubscription[] = []
  const isDown = { subscriptions: false }
  const shown = (c: FakeCharge) => ({
    id: c.id,
    tx_ref: c.reference,
    flw_ref: `FLW-${c.id}`,
    status: c.status,
    amount: c.amount,
    currency: c.currency,
    created_at: new Date(c.at).toISOString(),
    customer: { id: 7, email: `test_${c.email}` },
  })
  const answer = (data: unknown, status = 200) =>
    new Response(
      JSON.stringify({ status: status === 200 ? 'success' : 'error', message: 'Flutterwave’s words', data, meta: { page_info: { total_pages: 1 } } }),
      { status },
    )
  const add = (c: Omit<FakeCharge, 'id' | 'at'>) => {
    const charge = { ...c, id: charges.length + 1, at: Date.now() }

    charges.push(charge)

    return charge
  }
  const refund = (c: FakeCharge, amount = c.amount) =>
    refunds.push({ flw_ref: `FLW-${c.id}`, amount_refunded: amount, status: 'completed' })

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const { pathname, searchParams: query } = new URL(String(url))
    const path = pathname.replace('/v3', '')
    const body = init?.body ? JSON.parse(String(init.body)) : null
    const [, id, act] = /^\/transactions\/(\d+)\/(verify|refund)$/.exec(path) ?? []

    asked.push({ method: init!.method!, path, query, body })

    if (path === '/transactions/verify_by_reference') {
      const first = charges.find((c) => c.reference === query.get('tx_ref'))

      return first ? answer(shown(first)) : answer(null, 400)
    }

    if (path === '/transactions')
      return answer(
        charges
          .filter((c) => c.reference === query.get('tx_ref') && [null, c.status as string].includes(query.get('status')))
          .map(shown),
      )

    if (path === '/payment-plans') {
      paymentPlans.push({ id: paymentPlans.length + 100, ...body })

      return answer(paymentPlans.at(-1))
    }

    if (isDown.subscriptions && path.startsWith('/subscriptions')) return answer(null, 500)

    if (path === '/subscriptions')
      return answer(
        subscriptions
          .filter((s) => String(s.first.id) === query.get('transaction_id') && String(s.plan) === query.get('plan'))
          .map(({ id, plan, status, first }) => ({ id, plan, status, customer: { customer_email: `test_${first.email}` } })),
      )

    const [, subscription, change] = /^\/subscriptions\/(\d+)\/(cancel|activate)$/.exec(path) ?? []

    if (change) {
      const found = subscriptions.find((s) => s.id === Number(subscription))!

      found.status = change === 'cancel' ? 'cancelled' : 'active'

      return answer({ id: found.id })
    }

    if (path === '/refunds') return answer(refunds.filter((r) => [null, r.flw_ref].includes(query.get('flw_ref'))))
    if (act === 'verify') return answer(shown(charges.find((c) => c.id === Number(id))!))

    if (act === 'refund') {
      refund(charges.find((c) => c.id === Number(id))!)

      return answer({ id: 1 })
    }

    throw new Error(`Nobody answers ${path}.`)
  })

  /** Says that something happened to a payment. */
  const tell = (reference: string, hash = HASH, relayKey = '') => {
    const body = JSON.stringify({ event: 'charge.completed', data: { tx_ref: reference } })
    const relay = relayKey && createHmac('sha256', relayKey).update(body).digest('hex')

    return cashier.hear({ hash, signature: '', relay }, body)
  }

  /** Uses a card in a checkout. */
  const use = ({ reference, email, amount, currency, paymentPlan }: Checkout, some: Partial<FakeCharge> = {}) => {
    const charge = add({ reference, email, amount, currency, status: 'successful', ...some })

    if (paymentPlan && charge.status === 'successful')
      subscriptions.push({ id: subscriptions.length + 1, plan: paymentPlan, status: 'active', first: charge })

    return charge
  }

  /** Flutterwave charges whoever is still subscribed for the next period. */
  const renew = (status: FakeCharge['status'] = 'successful') => {
    for (const s of subscriptions.filter((s) => s.status === 'active')) {
      const { amount } = paymentPlans.find((p) => p.id === s.plan)!

      add({ reference: s.first.reference, email: s.first.email, amount, currency: s.first.currency, status })
      if (status === 'failed') s.status = 'cancelled'
    }
  }

  /** Finishes a checkout. */
  const pay = async (checkout: Checkout, some: Partial<FakeCharge> = {}) => {
    use(checkout, some)

    return tell(checkout.reference)
  }

  /** Buys Household for Kofi, all the way through. */
  const buy = async () => {
    const checkout = await cashier.buy('Kofi', 'household', 1, 'kofi@x.test')

    await pay(checkout)

    return checkout.reference
  }

  const chargeOf = (reference: string) => charges.find((c) => c.reference === reference)!
  const isBack = (reference: string) => refunds.some((r) => r.flw_ref === `FLW-${chargeOf(reference).id}`)

  return { asked, charges, paymentPlans, subscriptions, tell, use, pay, buy, renew, chargeOf, refund, refunds, isBack, isDown }
}

/** Moves the clock. */
const at = (time: number) => vi.spyOn(Date, 'now').mockReturnValue(time)

describe('paying', () => {
  it('starts a checkout at our price, with the discount for paying a year at once', async () => {
    const world = await open()
    const { paymentPlans } = fakeFlutterwave(world)

    expect(await world.cashier.buy('Kofi', 'household', 12, 'kofi@x.test')).toMatchObject({
      reference: expect.stringMatching(/^kin-/),
      key: 'FLWPUBK_TEST-1',
      email: 'kofi@x.test',
      amount: 76.8,
      about: 'Household for a year',
      currency: 'USD',
      app: 'kin-singularity',
      paymentPlan: 100,
    })
    await world.cashier.buy('Mina', 'household', 12, 'mina@x.test')
    expect(paymentPlans).toEqual([
      { id: 100, name: 'Kin Singularity Household', amount: 76.8, currency: 'USD', interval: 'yearly' },
    ])
    await expect(world.cashier.buy('Kofi', 'household', 5, 'kofi@x.test')).rejects.toThrow(/on offer/)
    await expect(world.cashier.buy('Kofi', 'free', 1, 'kofi@x.test')).rejects.toThrow(/on offer/)
    expect(world.memberships.of('Kofi').from).toBe('default')
  })
  it('puts someone on a plan once Flutterwave says so, and records what they paid', async () => {
    const world = await open()
    const { buy, tell, chargeOf, refund } = fakeFlutterwave(world)
    const id = await buy()

    await tell(id)
    expect(world.memberships.of('Kofi')).toMatchObject({ plan: { id: 'household' }, from: 'paid', ending: false })
    await expect(world.cashier.buy('Kofi', 'family', 1, 'kofi@x.test')).rejects.toThrow(/already paying/)
    await expect(world.office.answer(ME, { do: 'give', id: 'Kofi', plan: 'family', cycles: 1 })).rejects.toThrow(/paying/)

    const { payments } = (await world.ask(ME, 'payments', { do: 'payments', after: '' })).answer
    const { overview } = (await world.ask(ME, 'overview', { do: 'overview' })).answer

    expect(payments.map((p) => [p.handler, p.what, p.amount, p.state])).toEqual([['Kofi', 'Household', 800, 'paid']])
    expect(overview).toMatchObject({
      handlers: { total: 3 },
      income: [{ amount: 800, currency: 'USD' }],
      plans: [{ name: 'Household', paid: 1, given: 0 }, { name: 'Family' }],
      checkout: 'sandbox',
    })

    refund(chargeOf(id))
    expect(await world.cashier.collect()).toEqual(['Kofi'])
    await tell(id)
    expect(await world.accounts.plans.income(0)).toEqual([])
    expect(world.memberships.of('Kofi').from).toBe('default')
  })
  it('only believes Flutterwave, and only about what we sold', async () => {
    const world = await open()
    const { tell, pay } = fakeFlutterwave(world)
    const { cashier, memberships } = world

    vi.spyOn(console, 'error').mockImplementation(() => {})

    const checkout = await cashier.buy('Kofi', 'family', 1, 'kofi@x.test')
    const { reference } = checkout
    const signature = createHmac('sha256', HASH).update('{}').digest('base64')

    await expect(tell(reference, 'wrong')).rejects.toThrow(/didn’t come from Flutterwave/)
    await expect(cashier.hear({ hash: '', signature: 'wrong', relay: '' }, '{}')).rejects.toThrow(/didn’t come/)
    expect(await cashier.hear({ hash: '', signature, relay: '' }, '{}')).toBeNull()
    await tell(reference)
    expect(memberships.of('Kofi').from).toBe('default')
    await pay(checkout, { amount: 2 })
    expect(memberships.of('Kofi').from).toBe('default')
    expect(await tell('someone else’s')).toBeNull()
    expect(await cashier.look(reference, 'Mina')).toBeNull()
  })
  it('counts a payment that worked after another card failed in the same checkout', async () => {
    const world = await open()
    const { pay } = fakeFlutterwave(world)
    const checkout = await world.cashier.buy('Kofi', 'household', 1, 'kofi@x.test')

    await pay(checkout, { status: 'failed' })
    expect(world.memberships.of('Kofi').from).toBe('default')
    await pay(checkout)
    expect(world.memberships.of('Kofi').from).toBe('paid')
  })
  it('only ends a plan when all of the payment went back', async () => {
    const world = await open()
    const { buy, chargeOf, refund } = fakeFlutterwave(world)

    refund(chargeOf(await buy()), 2)
    expect(await world.cashier.collect()).toEqual([])
    expect(world.memberships.of('Kofi').from).toBe('paid')
  })
  it('never mixes test keys with live ones', () => {
    const keys = { FLUTTERWAVE_PUBLIC_KEY: 'FLWPUBK_TEST-1', FLUTTERWAVE_SECRET_KEY: 'FLWSECK-1' }

    expect(() => readConfig(keys)).toThrow(/same mode/)
    expect(() => readConfig({ ...keys, FLUTTERWAVE_SECRET_KEY: '' })).toThrow(/FLUTTERWAVE_SECRET_KEY/)
  })
  it('only listens to the payment relay once it has its secret', async () => {
    const world = await open(['Kofi'], { PAYMENT_RELAY_SECRET: 'relay' })
    const { tell, use } = fakeFlutterwave(world)
    const checkout = await world.cashier.buy('Kofi', 'household', 1, 'kofi@x.test')
    const { reference } = checkout

    use(checkout)
    await expect(tell(reference)).rejects.toThrow(/didn’t come/)
    await expect(tell(reference, HASH, 'wrong')).rejects.toThrow(/didn’t come/)
    await expect(tell(reference, 'wrong', 'relay')).rejects.toThrow(/didn’t come/)
    expect(await tell(reference, HASH, 'relay')).toBe('Kofi')
    expect(world.memberships.of('Kofi').from).toBe('paid')
  })
  it('stops renewing a plan that was refunded, even if nobody told us', async () => {
    const world = await open()
    const { buy, chargeOf, refund, renew, charges, subscriptions } = fakeFlutterwave(world)

    refund(chargeOf(await buy()))
    at(world.memberships.of('Kofi').until! + 1)
    expect(await world.cashier.collect()).toEqual(['Kofi'])
    expect(subscriptions).toMatchObject([{ status: 'cancelled' }])
    renew()
    expect(charges).toHaveLength(1)
    expect(world.memberships.of('Kofi').from).toBe('default')
    expect(await world.accounts.plans.income(0)).toEqual([])
  })
  it('counts each renewal once, whether or not Flutterwave tells us', async () => {
    const world = await open()
    const { buy, renew, tell } = fakeFlutterwave(world)
    const { cashier, memberships } = world
    const id = await buy()
    const due = memberships.of('Kofi').until!

    at(due + 1)
    expect(await cashier.collect()).toEqual([])
    expect(memberships.of('Kofi')).toMatchObject({ from: 'paid', late: false })
    renew()
    await tell(id)

    const next = memberships.of('Kofi').until!

    expect(next).toBeGreaterThan(due + 27 * DAY)
    await tell(id)
    at(next + 1)
    renew()
    expect(await cashier.collect()).toEqual(['Kofi'])
    expect(memberships.of('Kofi').until).toBeGreaterThan(next + 27 * DAY)
    expect(await world.accounts.plans.income(0)).toEqual([{ amount: 2400, currency: 'USD' }])
  })
  it('gives someone three days to pay with another card when a renewal fails', async () => {
    const world = await open()
    const { buy, pay, renew, subscriptions } = fakeFlutterwave(world)
    const { cashier, memberships } = world

    await buy()

    const due = memberships.of('Kofi').until!

    at(due + 1)
    renew('failed')
    expect(await cashier.collect()).toEqual(['Kofi'])
    expect(memberships.of('Kofi')).toMatchObject({ from: 'paid', late: true, until: due + 3 * DAY + 1 })
    await expect(cashier.renew('Kofi', true)).rejects.toThrow(/another card/)

    const checkout = await cashier.changeCard('Kofi')

    expect(checkout.amount).toBe(8)
    at(due + 3 * DAY + 2)
    await cashier.collect()
    expect(memberships.of('Kofi').from).toBe('default')
    await pay(checkout)
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'household' }, from: 'paid', late: false })
    expect(subscriptions.map((s) => s.status)).toEqual(['cancelled', 'active'])
  })
  it('ends a plan that was cancelled from Flutterwave’s email', async () => {
    const world = await open()
    const { buy, subscriptions } = fakeFlutterwave(world)

    await buy()
    subscriptions[0]!.status = 'cancelled'
    at(world.memberships.of('Kofi').until! + 1)
    expect(await world.cashier.collect()).toEqual(['Kofi'])
    expect(world.memberships.of('Kofi').from).toBe('default')
  })
  it('takes what’s left off when someone changes card', async () => {
    const world = await open()
    const { buy, pay, subscriptions } = fakeFlutterwave(world)
    const { cashier, memberships } = world
    const now = Date.now()

    at(now)
    await buy()
    await expect(cashier.changeCard('Kofi')).rejects.toThrow(/in 8 days/)

    const half = (now + memberships.of('Kofi').until!) / 2

    at(half)

    const checkout = await cashier.changeCard('Kofi')

    expect(checkout).toMatchObject({ amount: 4, paymentPlan: 100 })
    await pay(checkout)
    expect(memberships.of('Kofi')).toMatchObject({ from: 'paid', until: endOf({ interval: 'month', every: 1 }, half) })
    expect(subscriptions.map((s) => s.status)).toEqual(['cancelled', 'active'])
  })
  it('says what switching costs first, then switches', async () => {
    const world = await open()
    const { buy, pay, renew, subscriptions } = fakeFlutterwave(world)
    const { cashier, memberships } = world
    const now = Date.now()

    at(now)
    await expect(cashier.switch('Kofi', 'family', 1)).rejects.toThrow(/aren’t paying/)
    await buy()

    const until = memberships.of('Kofi').until!

    at((now + until) / 2)
    await expect(cashier.quote('Kofi', 'household', 1)).rejects.toThrow(/what you have now/)
    expect(await cashier.quote('Kofi', 'family', 1)).toMatchObject({ plan: 'family', cycles: 1, due: 1400, currency: 'USD' })

    const checkout = await cashier.switch('Kofi', 'family', 1)

    expect(memberships.of('Kofi').plan.id).toBe('household')
    await pay(checkout)
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'family' }, cycles: 1 })
    expect(subscriptions.map((s) => s.status)).toEqual(['cancelled', 'active'])

    const next = memberships.of('Kofi').until!

    expect(await cashier.quote('Kofi', 'household', 1)).toMatchObject({ due: 0, until: next })
    await expect(cashier.switch('Kofi', 'household', 1)).rejects.toThrow(/when it ends/)
    at(next + 1)
    renew()
    await cashier.collect()
    expect(await world.accounts.plans.income(0)).toEqual([{ amount: 800 + 1400 + 1800, currency: 'USD' }])
  })
  it('cancels, and carries on after all', async () => {
    const world = await open()
    const { buy, renew, charges, subscriptions } = fakeFlutterwave(world)
    const { cashier, memberships } = world

    await buy()

    const { until } = memberships.of('Kofi')

    await cashier.renew('Kofi', false)
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'household' }, ending: true })
    expect(subscriptions).toMatchObject([{ status: 'cancelled' }])
    await cashier.renew('Kofi', true)
    expect(memberships.of('Kofi').ending).toBe(false)
    expect(subscriptions).toMatchObject([{ status: 'active' }])
    await cashier.renew('Kofi', false)
    at(until! + 1)
    renew()
    await cashier.collect()
    expect(memberships.of('Kofi').from).toBe('default')
    expect(charges).toHaveLength(1)
  })
  it('sends the money back when someone pays for something they can’t use', async () => {
    const world = await open()
    const { pay, isBack, use, tell, refunds, subscriptions } = fakeFlutterwave(world)
    const { cashier, memberships } = world
    const [first, second] = [
      await cashier.buy('Kofi', 'household', 1, 'kofi@x.test'),
      await cashier.buy('Kofi', 'family', 1, 'kofi@x.test'),
    ]

    await pay(first)
    await pay(second)
    expect(isBack(second.reference)).toBe(true)
    expect(subscriptions.map((s) => s.status)).toEqual(['active', 'cancelled'])
    await cashier.renew('Kofi', false)

    const late = use({ ...first, paymentPlan: null })

    await tell(first.reference)
    expect(refunds.at(-1)).toMatchObject({ flw_ref: `FLW-${late.id}` })
    expect(memberships.of('Kofi').plan.id).toBe('household')
  })
  it('tries again when a plan couldn’t be stopped', async () => {
    const world = await open()
    const { buy, pay, subscriptions, isDown } = fakeFlutterwave(world)
    const { cashier, memberships } = world

    vi.spyOn(console, 'error').mockImplementation(() => {})
    await buy()

    const checkout = await cashier.switch('Kofi', 'family', 1)

    isDown.subscriptions = true
    await pay(checkout)
    expect(memberships.of('Kofi').plan.id).toBe('family')
    expect(subscriptions.map((s) => s.status)).toEqual(['active', 'active'])
    isDown.subscriptions = false
    at(Date.now() + DAY / 12)
    await cashier.collect()
    expect(subscriptions.map((s) => s.status)).toEqual(['cancelled', 'active'])
    expect(memberships.of('Kofi').plan.id).toBe('family')
  })
  it('remembers roles, plans and payments after a restart', async () => {
    const world = await open()

    await fakeFlutterwave(world).buy()
    await world.accounts.close()

    const again = openAccountStore(world.cfg)
    const plans = new Plans(again.plans)
    const memberships = new Memberships(plans, again.plans)

    await again.open()
    await plans.open()
    await memberships.tidy(['Kofi'])
    expect(memberships.of('Kofi')).toMatchObject({ plan: { id: 'household' }, from: 'paid' })
    expect((await again.plans.paying('Kofi', Date.now()))!.deal).toMatchObject({ paymentPlan: '100', first: '1', email: 'kofi@x.test', price: 800 })
    expect((await again.roles.handler(ME))!.role).toBe('admin')
    await again.close()
  })
})

describe('the shop', () => {
  /** A world where Kofi watches over Ada, and a way to buy her something. */
  async function visit() {
    const world = await open()
    const { game, cashier } = world
    const fake = fakeFlutterwave(world)

    game.greet('Kofi')
    game.claim('Kofi', 'ada')

    const ada = game.w.people.ada!
    const order = async (bundle: string) => cashier.sell('Kofi', game.order('Kofi', 'ada', bundle), 'kofi@x.test')

    return { ...world, ...fake, ada, order }
  }

  it('brings someone what was bought for them, once', async () => {
    const { accounts, ada, order, pay, tell, cashier, memberships, game } = await visit()
    const checkout = await order('opening_night')
    const { reference } = checkout

    expect(checkout).toMatchObject({ amount: 4, currency: 'USD', about: 'Opening night' })
    expect(ada.wardrobe!.some((o) => o.parcel)).toBe(false)

    await pay(checkout)
    await tell(reference)
    await cashier.collect()

    expect(ada.wardrobe!.filter((o) => o.parcel === reference)).toHaveLength(4)
    expect(ada.wearing!.jacket).toMatchObject({ kind: 'blazer', colour: 'gold' })
    expect(game.w.events.filter((e) => e.title === 'A delivery comes for Ada')).toHaveLength(1)
    expect(memberships.of('Kofi').from).toBe('default')
    expect(await accounts.plans.payments(null, 9)).toMatchObject([{ what: 'Opening night', period: null, state: 'paid' }])
    await expect(order('opening_night')).rejects.toThrow(/already has this/)
  })

  it('brings it again when the world forgot, until it’s surely saved', async () => {
    const { accounts, ada, order, pay, cashier, game } = await visit()
    const checkout = await order('playroom')
    const { reference } = checkout
    const theirs = () => game.w.things!.filter((t) => t.parcel === reference && t.owner === ada.id)

    await pay(checkout)
    expect(theirs()).toHaveLength(3)

    game.w.things = game.w.things!.filter((t) => !t.parcel)
    game.w.parcels = []
    await cashier.collect()
    expect(theirs()).toHaveLength(3)

    at(Date.now() + DAY)
    await cashier.collect()
    expect(await accounts.plans.undelivered(9)).toEqual([])
    expect(game.w.parcels).toEqual([])
  })

  it('takes it back after a refund', async () => {
    const { ada, order, pay, chargeOf, refund, cashier, game } = await visit()

    for (const bundle of ['first_frost', 'playroom']) {
      const checkout = await order(bundle)

      await pay(checkout)
      refund(chargeOf(checkout.reference))
    }

    await cashier.collect()

    expect(ada.wardrobe!.some((o) => o.parcel)).toBe(false)
    expect(Object.values(ada.wearing!).some((o) => o.colour === 'silver')).toBe(false)
    expect(game.w.things!.some((t) => t.parcel)).toBe(false)
  })

  it('sends the money back when whoever it was for has died', async () => {
    const { accounts, ada, order, pay, isBack } = await visit()
    const checkout = await order('spring_fair')
    const { reference } = checkout

    ada.alive = false
    await pay(checkout)

    expect(isBack(reference)).toBe(true)
    expect(await accounts.plans.payment(reference)).toMatchObject({ state: 'refunded' })
  })

  it('refuses what someone can’t use, and characters who aren’t yours', async () => {
    const { ada, game, order } = await visit()

    await expect(order('a crown')).rejects.toThrow(/isn’t in the shop/)
    expect(() => game.order('Mina', 'ada', 'playroom')).toThrow()

    ada.address = null
    await expect(order('playroom')).rejects.toThrow(/need a home/)
  })

  it('never lets what came from the shop be sold or given away', async () => {
    const { ada, game, order, pay } = await visit()

    await pay(await order('first_frost'))
    await pay(await order('playroom'))
    game.w.things = game.w.things!.filter((t) => t.owner !== ada.id || t.parcel)
    for (const t of game.w.things) t.since = -1e9
    game.w.accounts['bank:ada'] = 0
    game.w.accounts['cash:ada'] = 0

    const { wardrobe, homes } = game.simulation
    const options: string[] = []
    const friend = game.w.people.tomas!

    game.decisions.furnishing.options(ada, (_, label) => options.push(label))
    expect(options.some((o) => o.startsWith('Sell'))).toBe(false)
    expect(game.decisions.furnishing.present(ada, friend)).toBeNull()
    expect(homes.things.ownedBy('ada')).toHaveLength(3)

    expect(wardrobe.spareFor(ada, friend)?.colour).not.toBe('silver')
  })

  it('keeps the shop’s colours out of the market', () => {
    expect(SHOP_COLOURS.some((c) => MARKET_COLOURS.includes(c))).toBe(false)
    for (const bundle of Object.values(BUNDLES))
      for (const { colour } of [...Object.values(bundle.wear), ...bundle.furnish]) expect(SHOP_COLOURS).toContain(colour)
  })
})
