import {
  PLANS_MAX,
  bundleOf,
  type Interval,
  type Money,
  type PaymentRow,
  type PaymentState,
  type Plan,
} from '@singularity/shared'
import type pg from 'pg'

/** What someone pays for a plan, and how. */
export interface Deal {
  /** For each period, in the smallest unit. */
  price: number
  currency: string
  interval: Interval
  frequency: number
  /** When the period they're in began. */
  since: number
  /** What the period they're in cost them. */
  worth: number
  /** The address Flutterwave ties their subscription to. */
  email: string
  /** The Flutterwave payment plan that renews it. */
  paymentPlan: string
  /** Flutterwave's id for the charge that started it. */
  first: string
  /** The last payment that counted towards this. */
  last: string
  /** Flutterwave won't charge them again. */
  stopped: boolean
}

/** Time a handler has on a plan, paid for or given to them. */
export interface Subscription {
  /** For one that's paid for, the same as the payment that started it, which its renewals carry too. */
  id: string
  handler: string
  plan: string
  from: 'paid' | 'given'
  cycles: number
  /** Flutterwave's code for the person paying. */
  customer: string
  /** When what they've paid for ends. */
  ends: number
  /** It stops at the end instead of being paid for again. */
  ending: boolean
  /** When a payment first failed. */
  late: number | null
  /** The handler keeps the plan until then. */
  until: number
  /** It's over for good. */
  closed: boolean
  /** When it last changed, so that older news is ignored. */
  at: number
  /** When to look at it next. */
  next: number | null
  /** Empty for a gift. */
  deal: Deal | null
}

/** 'switch' and 'card' replace a subscription, with another plan or another card. 'shop' buys something for a character. */
export type PaymentKind = 'start' | 'renewal' | 'card' | 'switch' | 'shop'

/** What a payment in the shop is for. */
export interface Order {
  bundle: string
  /** The character who gets it. */
  person: string
  /** It's theirs, and won't get lost if the server stops. */
  delivered: boolean
}

export interface Payment extends Money {
  /** What Flutterwave calls its `tx_ref`. A renewal has Flutterwave's own id after that. */
  id: string
  kind: PaymentKind
  /** What it renews or replaces, or empty for a new one. */
  subscription: string
  handler: string
  /** Empty for something from the shop. */
  plan: string
  cycles: number
  /** Kept as it was when they paid, in case the plan changes. */
  interval: Interval
  frequency: number
  /** What was asked for. */
  price: number
  /** What each period costs from then on. */
  renews: number
  priceCurrency: string
  state: PaymentState
  at: number
  /** Where the receipt goes. */
  email: string
  /** Flutterwave's own reference once it's paid, or empty. */
  receipt: string
  /** The Flutterwave payment plan it puts them on, or empty. */
  paymentPlan: string
  order?: Order | null
}

export interface PlanStore {
  /** In the order they're shown. */
  plans(): Promise<Plan[]>
  /** Adds or changes a plan. Being the default or the highlighted one is taken from whichever plan had it. */
  save(plan: Plan): Promise<void>
  /** Deletes a plan, unless someone has had it. */
  remove(id: string): Promise<boolean>
  /** How many handlers are on each plan now. */
  counts(now: number): Promise<{ plan: string; from: Subscription['from']; handlers: number }[]>
  /** Everything these handlers have that hasn't run out. */
  running(handlers: string[], now: number): Promise<Subscription[]>
  subscription(id: string): Promise<Subscription | null>
  /** The one this handler is paying for, even if a payment is late. */
  paying(handler: string, now: number): Promise<Subscription | null>
  /** Saves a subscription, unless something newer is already saved. */
  keep(subscription: Subscription): Promise<void>
  /** Takes subscriptions that are due, and puts them off until `next` so nobody else takes them too. */
  claim(now: number, next: number, limit: number): Promise<Pick<Subscription, 'id' | 'handler'>[]>
  /** The Flutterwave payment plan for a price, if there's one yet. */
  paymentPlan(price: string): Promise<string | null>
  keepPaymentPlan(price: string, id: string): Promise<void>
  /** Ends whatever this handler was given. */
  endGifts(handler: string, now: number): Promise<void>
  payment(id: string): Promise<Payment | null>
  /** Adds a payment, or changes the state, amount and receipt of one that's there. A refund is never undone. */
  pay(payment: Payment): Promise<void>
  /** Payments that were started between two times and never settled, newest first. */
  unfinished(from: number, to: number, limit: number): Promise<Pick<Payment, 'id'>[]>
  /** The paid ones among these, by Flutterwave's own references. */
  paidWith(receipts: string[]): Promise<Payment[]>
  /** Paid orders from the shop that may still be on their way, oldest first. */
  undelivered(limit: number): Promise<Payment[]>
  /** Remembers that an order has arrived. */
  arrived(id: string): Promise<void>
  /** Newest first. */
  payments(after: { at: number; id: string } | null, limit: number): Promise<PaymentRow[]>
  /** What was paid since then, in each currency. */
  income(since: number): Promise<Money[]>
}

const inOrder = (a: Plan, b: Plan) =>
  Number(b.isDefault) - Number(a.isDefault) || a.sort - b.sort || a.price - b.price || (a.id < b.id ? -1 : 1)

/** A payment as admins see it. */
const rowOf = (p: Payment, handler: string, plan: string | null | undefined): PaymentRow => ({
  id: p.id,
  handler,
  what: p.order ? (bundleOf(p.order.bundle)?.name ?? p.order.bundle) : (plan ?? p.plan),
  period: p.order ? null : { interval: p.interval, frequency: p.frequency },
  state: p.state,
  amount: p.amount,
  currency: p.currency,
  at: p.at,
})

const later = (a: Subscription, b: Subscription) => b.at - a.at

/** What FilePlans saves. */
export interface SavedPlans {
  plans: Plan[]
  subscriptions: Subscription[]
  payments: Payment[]
  /** Flutterwave's payment plans, by price. */
  paymentPlans?: Record<string, string>
}

/** For trying the game on your own computer. */
export class FilePlans implements PlanStore {
  saved: SavedPlans = { plans: [], subscriptions: [], payments: [] }
  private readonly names: (ids: string[]) => Promise<Map<string, string>>
  private readonly write: () => Promise<void>

  constructor(names: (ids: string[]) => Promise<Map<string, string>>, write: () => Promise<void>) {
    this.names = names
    this.write = write
  }

  async plans() {
    return structuredClone(this.saved.plans).sort(inOrder)
  }

  async save(plan: Plan) {
    const others = this.saved.plans.filter((p) => p.id !== plan.id)

    for (const p of others) {
      if (plan.isDefault) p.isDefault = false
      if (plan.highlighted) p.highlighted = false
    }

    this.saved.plans = [...others, structuredClone(plan)]
    await this.write()
  }

  async remove(id: string) {
    const { subscriptions, payments } = this.saved

    if ([...subscriptions, ...payments].some((x) => x.plan === id)) return false

    this.saved.plans = this.saved.plans.filter((p) => p.id !== id)
    await this.write()

    return true
  }

  async counts(now: number) {
    const running = this.saved.subscriptions.filter((s) => s.until > now)
    const groups = Object.values(Object.groupBy(running, (s) => `${s.plan} ${s.from}`))

    return groups.map((g) => ({
      plan: g![0]!.plan,
      from: g![0]!.from,
      handlers: new Set(g!.map((s) => s.handler)).size,
    }))
  }

  async running(handlers: string[], now: number) {
    const wanted = new Set(handlers)

    return this.saved.subscriptions.filter((s) => s.until > now && wanted.has(s.handler)).sort(later)
  }

  async subscription(id: string) {
    return this.saved.subscriptions.find((s) => s.id === id) ?? null
  }

  async paying(handler: string, now: number) {
    const all = this.saved.subscriptions.filter(
      (s) => s.handler === handler && s.from === 'paid' && !s.closed && s.until > now,
    )

    return all.sort(later)[0] ?? null
  }

  async keep(subscription: Subscription) {
    const old = await this.subscription(subscription.id)

    if (old && old.at > subscription.at) return

    this.saved.subscriptions = [...this.saved.subscriptions.filter((s) => s !== old), { ...subscription }]
    await this.write()
  }

  async claim(now: number, next: number, limit: number) {
    const due = this.saved.subscriptions.filter((s) => !s.closed && s.next != null && s.next <= now).slice(0, limit)

    if (!due.length) return []

    for (const s of due) s.next = next
    await this.write()

    return due
  }

  async paymentPlan(price: string) {
    return this.saved.paymentPlans?.[price] ?? null
  }

  async keepPaymentPlan(price: string, id: string) {
    this.saved.paymentPlans = { ...this.saved.paymentPlans, [price]: id }
    await this.write()
  }

  async endGifts(handler: string, now: number) {
    for (const s of this.saved.subscriptions)
      if (s.handler === handler && s.from === 'given' && s.until > now) Object.assign(s, { until: now, closed: true })

    await this.write()
  }

  async payment(id: string) {
    return this.saved.payments.find((p) => p.id === id) ?? null
  }

  async pay(payment: Payment) {
    const old = await this.payment(payment.id)

    if (!old) this.saved.payments.push({ ...payment })
    else if (old.state !== 'refunded')
      Object.assign(old, { state: payment.state, amount: payment.amount, currency: payment.currency, at: payment.at, receipt: payment.receipt })

    await this.write()
  }

  async unfinished(from: number, to: number, limit: number) {
    return this.saved.payments
      .filter((p) => p.state === 'started' && p.at >= from && p.at <= to)
      .sort((a, b) => b.at - a.at)
      .slice(0, limit)
  }

  async paidWith(receipts: string[]) {
    return this.saved.payments.filter((p) => p.state === 'paid' && p.receipt && receipts.includes(p.receipt))
  }

  async undelivered(limit: number) {
    return this.saved.payments
      .filter((p) => p.state === 'paid' && p.order && !p.order.delivered)
      .sort((a, b) => a.at - b.at)
      .slice(0, limit)
  }

  async arrived(id: string) {
    const payment = await this.payment(id)

    if (payment?.order) payment.order = { ...payment.order, delivered: true }
    await this.write()
  }

  async payments(after: { at: number; id: string } | null, limit: number) {
    const shown = this.saved.payments
      .filter((p) => !after || p.at < after.at || (p.at === after.at && p.id < after.id))
      .sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
      .slice(0, limit)
    const names = await this.names(shown.map((p) => p.handler))
    const plans = new Map(this.saved.plans.map((p) => [p.id, p.name]))

    return shown.map((p) => rowOf(p, names.get(p.handler) ?? '', plans.get(p.plan)))
  }

  async income(since: number) {
    const sums = new Map<string, number>()

    for (const p of this.saved.payments)
      if (p.state === 'paid' && p.at >= since) sums.set(p.currency, (sums.get(p.currency) ?? 0) + p.amount)

    return [...sums].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount)
  }
}

export const PLAN_TABLES = `
create table if not exists plans (id text primary key, body jsonb not null);
create table if not exists handler_subscriptions (id text primary key, handler text not null references handlers (id) on delete cascade, plan text not null references plans (id), origin text not null, cycles int not null, customer text not null, ends bigint not null, ending boolean not null, late bigint, until bigint not null, closed boolean not null, at bigint not null);
create table if not exists handler_payments (id text primary key, handler text not null references handlers (id) on delete cascade, plan text not null references plans (id), cycles int not null, interval text not null, frequency int not null, price bigint not null, price_currency text not null, state text not null, amount bigint not null, currency text not null, at bigint not null);
alter table handler_subscriptions add column if not exists next bigint, add column if not exists deal jsonb;
alter table handler_payments add column if not exists kind text not null default 'start', add column if not exists subscription text not null default '', add column if not exists renews bigint not null default 0, add column if not exists shop_order jsonb, add column if not exists email text not null default '', add column if not exists receipt text not null default '', add column if not exists payment_plan text not null default '', alter column plan drop not null;
create index if not exists handler_payments_undelivered on handler_payments (at) where state = 'paid' and not (shop_order->>'delivered')::boolean;
create index if not exists handler_payments_by_receipt on handler_payments (receipt) where receipt <> '';
create index if not exists handler_subscriptions_due on handler_subscriptions (next) where not closed;
create index if not exists handler_payments_unsettled on handler_payments (at) where state = 'started';
create table if not exists payment_plans (price text primary key, id text not null);
create index if not exists handler_subscriptions_by_handler on handler_subscriptions (handler, until);
create index if not exists handler_subscriptions_by_end on handler_subscriptions (until);
create index if not exists handler_payments_by_time on handler_payments (at desc, id desc);`

const SUBSCRIPTION =
  'id, handler, plan, origin as "from", cycles, customer, ends::float8 as ends, ending, late::float8 as late, until::float8 as until, closed, at::float8 as at, next::float8 as next, deal'
const PAYMENT = 'p.id, p.kind, p.subscription, p.renews::float8 as renews, p.handler, coalesce(p.plan, \'\') as plan, p.shop_order as "order", p.cycles, p.interval, p.frequency, p.price::float8 as price, p.price_currency as "priceCurrency", p.state, p.amount::float8 as amount, p.currency, p.at::float8 as at, p.email, p.receipt, p.payment_plan as "paymentPlan"'

/** Shares the accounts' connections. */
export class PostgresPlans implements PlanStore {
  private readonly pool: pg.Pool

  constructor(pool: pg.Pool) {
    this.pool = pool
  }

  async open() {
    await this.pool.query(PLAN_TABLES)
  }

  async plans() {
    const { rows } = await this.pool.query<{ body: Plan }>('select body from plans limit $1', [PLANS_MAX + 1])

    return rows.map((r) => r.body).sort(inOrder)
  }

  /** One statement, so there's never a moment with two default plans or none. */
  async save(plan: Plan) {
    await this.pool.query(
      `with others as (update plans set body = body
        || case when $3 then '{"isDefault": false}'::jsonb else '{}'::jsonb end
        || case when $4 then '{"highlighted": false}'::jsonb else '{}'::jsonb end
        where id <> $1 and ($3 or $4))
      insert into plans (id, body) values ($1, $2) on conflict (id) do update set body = $2`,
      [plan.id, JSON.stringify(plan), plan.isDefault, plan.highlighted],
    )
  }

  async remove(id: string) {
    const { rowCount } = await this.pool.query(
      `delete from plans where id = $1 and not exists (select 1 from handler_subscriptions where plan = $1)
      and not exists (select 1 from handler_payments where plan = $1)`,
      [id],
    )

    return rowCount === 1
  }

  async counts(now: number) {
    const { rows } = await this.pool.query<{ plan: string; from: Subscription['from']; handlers: number }>(
      `select plan, origin as "from", count(distinct handler)::int as handlers from handler_subscriptions where until > $1 group by plan, origin`,
      [now],
    )

    return rows
  }

  async running(handlers: string[], now: number) {
    const { rows } = await this.pool.query<Subscription>(
      `select ${SUBSCRIPTION} from handler_subscriptions where handler = any($1) and until > $2 order by at desc`,
      [handlers, now],
    )

    return rows
  }

  subscription(id: string) {
    return this.one<Subscription>(`select ${SUBSCRIPTION} from handler_subscriptions where id = $1`, id)
  }

  paying(handler: string, now: number) {
    return this.one<Subscription>(
      `select ${SUBSCRIPTION} from handler_subscriptions where handler = $1 and origin = 'paid' and not closed and until > $2 order by at desc limit 1`,
      handler,
      now,
    )
  }

  async keep(s: Subscription) {
    await this.pool.query(
      `insert into handler_subscriptions as s (id, handler, plan, origin, cycles, customer, ends, ending, late, until, closed, at, next, deal)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      on conflict (id) do update set plan = $3, cycles = $5, customer = $6, ends = $7, ending = $8, late = $9, until = $10, closed = $11, at = $12, next = $13, deal = $14
      where s.at <= $12`,
      [s.id, s.handler, s.plan, s.from, s.cycles, s.customer, s.ends, s.ending, s.late, s.until, s.closed, s.at, s.next, s.deal],
    )
  }

  async claim(now: number, next: number, limit: number) {
    const { rows } = await this.pool.query<Pick<Subscription, 'id' | 'handler'>>(
      `update handler_subscriptions set next = $2 where id in (
        select id from handler_subscriptions where not closed and next <= $1 order by next limit $3 for update skip locked
      ) returning id, handler`,
      [now, next, limit],
    )

    return rows
  }

  async paymentPlan(price: string) {
    return (await this.one<{ id: string }>('select id from payment_plans where price = $1', price))?.id ?? null
  }

  async keepPaymentPlan(price: string, id: string) {
    await this.pool.query(
      'insert into payment_plans (price, id) values ($1, $2) on conflict (price) do update set id = $2',
      [price, id],
    )
  }

  async endGifts(handler: string, now: number) {
    await this.pool.query(
      "update handler_subscriptions set until = $2, closed = true where handler = $1 and origin = 'given' and until > $2",
      [handler, now],
    )
  }

  payment(id: string) {
    return this.one<Payment>(`select ${PAYMENT} from handler_payments p where id = $1`, id)
  }

  async pay(p: Payment) {
    await this.pool.query(
      `insert into handler_payments as old (id, handler, plan, cycles, interval, frequency, price, price_currency, state, amount, currency, at, kind, subscription, renews, shop_order, email, receipt, payment_plan)
      values ($1, $2, nullif($3, ''), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      on conflict (id) do update set state = $9, amount = $10, currency = $11, at = $12, receipt = $18 where old.state <> 'refunded'`,
      [p.id, p.handler, p.plan, p.cycles, p.interval, p.frequency, p.price, p.priceCurrency, p.state, p.amount, p.currency, p.at, p.kind, p.subscription, p.renews, p.order ?? null, p.email, p.receipt, p.paymentPlan],
    )
  }

  async unfinished(from: number, to: number, limit: number) {
    const { rows } = await this.pool.query<Pick<Payment, 'id'>>(
      `select id from handler_payments where state = 'started' and at between $1 and $2 order by at desc limit $3`,
      [from, to, limit],
    )

    return rows
  }

  async paidWith(receipts: string[]) {
    const { rows } = await this.pool.query<Payment>(
      `select ${PAYMENT} from handler_payments p where receipt <> '' and receipt = any($1) and state = 'paid'`,
      [receipts],
    )

    return rows
  }

  async undelivered(limit: number) {
    const { rows } = await this.pool.query<Payment>(
      `select ${PAYMENT} from handler_payments p where state = 'paid' and not (shop_order->>'delivered')::boolean order by at limit $1`,
      [limit],
    )

    return rows
  }

  async arrived(id: string) {
    await this.pool.query(
      `update handler_payments set shop_order = shop_order || '{"delivered": true}'::jsonb where id = $1`,
      [id],
    )
  }

  async payments(after: { at: number; id: string } | null, limit: number) {
    const { rows } = await this.pool.query<Payment & { handlerName: string; planName: string | null }>(
      `select ${PAYMENT}, h.name as "handlerName", l.body->>'name' as "planName" from handler_payments p
      join handlers h on h.id = p.handler left join plans l on l.id = p.plan
      where $1::bigint is null or (p.at, p.id) < ($1, $2) order by p.at desc, p.id desc limit $3`,
      [after?.at ?? null, after?.id ?? '', limit],
    )

    return rows.map((p) => rowOf(p, p.handlerName, p.planName))
  }

  async income(since: number) {
    const { rows } = await this.pool.query<Money>(
      `select currency, sum(amount)::float8 as amount from handler_payments where state = 'paid' and at >= $1 group by currency order by 2 desc`,
      [since],
    )

    return rows
  }

  private async one<T extends object>(sql: string, ...values: unknown[]) {
    const { rows } = await this.pool.query<T>(sql, values)

    return rows[0] ?? null
  }
}
