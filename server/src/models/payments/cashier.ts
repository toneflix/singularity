import {
  BUNDLE_CURRENCY,
  CURRENCIES,
  billingOf,
  bundleOf,
  endOf,
  periodOf,
  periodWords,
  unitsIn,
  type Bundle,
  type Checkout,
  type Currency,
  type Plan,
  type Quote,
  type Shop,
} from '@singularity/shared'
import { randomUUID } from 'node:crypto'
import type { Bill, Charge, Flutterwave, Signatures, Subscriber } from '../../services/payments/flutterwave.ts'
import { Guard } from '../accounts/guard.ts'
import type { Memberships } from './memberships.ts'
import type { Courier } from './parcels.ts'
import type { Plans } from './plans.ts'
import type { Deal, Payment, PaymentKind, PlanStore, Subscription } from './planstore.ts'
import { Sorry } from '../../sorry.ts'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** How long someone keeps their plan when a renewal is late. */
const GRACE = 3 * DAY
/** How long to wait before looking at the same plan again. */
const LEASE = 60 * MINUTE
/** How long someone has to finish a checkout before we ask after it. */
const PATIENCE = 10 * MINUTE
/** How often to ask after payments that never finished, and for how long. */
const LOOK_EVERY = 10 * MINUTE
const LOOK_FOR = DAY
/** How far back to look for refunds each time. */
const REFUNDS_FOR = 3 * DAY
const AT_ONCE = 50
const TRIES = 10
const LOOKS = 30

/** The plan someone is paying for. */
interface Order {
  plan: Plan
  cycles: number
  price: number
}

interface PaidSubscription extends Subscription {
  deal: Deal
}

/** Works out from the rest when a plan runs out and when to ask for money next. */
const timed = (s: PaidSubscription): PaidSubscription => ({
  ...s,
  until: s.ending ? s.ends : (s.late ?? s.ends) + GRACE,
  next: s.ends,
  closed: false,
})

/** What's left of the time they've paid for, in money. */
function creditOf({ ends, until, deal }: PaidSubscription, now: number) {
  if (until <= now) return 0

  const left = Math.min(1, Math.max(0, ends - now) / Math.max(1, ends - deal.since))

  return Math.round(deal.worth * left)
}

/** Whether what someone had has moved on since they opened a checkout to replace it. What came off the price only holds for a day. */
const isStale = (s: PaidSubscription, { at, price, renews }: Payment, paidAt: number) =>
  s.deal.since > at || (price < renews && paidAt - at > DAY)

const subscriberOf = ({ deal: { first, paymentPlan, email } }: PaidSubscription): Subscriber => ({ first, paymentPlan, email })

/** Something from the shop, and who it's for. */
export interface Present extends Bundle {
  bundle: string
  person: string
}

/** Sells plans and things from the shop through Flutterwave, which renews the plans, and keeps track of who has paid. */
export class Cashier {
  private readonly plans: Plans
  private readonly memberships: Memberships
  private readonly store: PlanStore
  private readonly flutterwave: Flutterwave | null
  private readonly courier: Courier | null
  private readonly guard = new Guard()
  /** The last thing that's happening for each handler, so that two never overlap. */
  private readonly turns = new Map<string, Promise<unknown>>()
  private collecting = false
  private looked = 0

  constructor(plans: Plans, memberships: Memberships, store: PlanStore, flutterwave: Flutterwave | null, courier: Courier | null = null) {
    this.plans = plans
    this.memberships = memberships
    this.store = store
    this.flutterwave = flutterwave
    this.courier = courier
  }

  get mode() {
    return !this.flutterwave ? 'off' : this.flutterwave.sandbox ? 'sandbox' : 'live'
  }

  shop(handler: string): Omit<Shop, 'email'> {
    return {
      plans: this.plans.offered,
      mine: this.memberships.of(handler),
      checkout: this.mode,
    }
  }

  /** Gets a checkout ready for someone who isn't paying yet. */
  buy(handler: string, plan: unknown, cycles: unknown, email: string): Promise<Checkout> {
    return this.inTurn(handler, async () => {
      const order = this.order(plan, cycles)

      if (await this.store.paying(handler, Date.now())) throw new Sorry('You’re already paying for a plan. You can switch instead.')

      return this.checkout(this.payment('start', handler, order, `kin-${randomUUID()}`, email))
    })
  }

  /** Gets a checkout ready for something from the shop. */
  sell(handler: string, { bundle, person, price }: Present, email: string): Promise<Checkout> {
    return this.inTurn(handler, () => {
      const now = Date.now()

      return this.checkout({
        id: `kin-${randomUUID()}`,
        kind: 'shop',
        subscription: '',
        handler,
        plan: '',
        cycles: 1,
        interval: 'day',
        frequency: 1,
        price,
        renews: 0,
        priceCurrency: BUNDLE_CURRENCY,
        state: 'started',
        amount: price,
        currency: BUNDLE_CURRENCY,
        at: now,
        email,
        receipt: '',
        paymentPlan: '',
        order: { bundle, person, delivered: false },
      })
    })
  }

  /** Gets a checkout ready to start the same plan again on another card, at the price they already pay. */
  changeCard(handler: string): Promise<Checkout> {
    return this.inTurn(handler, async () => {
      const paying = await this.caughtUp(handler)
      const now = Date.now()
      const { price, worth, since, currency } = paying.deal
      const due = price - creditOf(paying, now)
      const least = CURRENCIES[currency as Currency]

      if (due < least) {
        const ready = paying.ends - ((paying.ends - since) * Math.max(0, price - least)) / Math.max(1, worth)
        const days = Math.max(1, Math.ceil((ready - now) / DAY))

        throw new Sorry(`You’ve only just paid. You can change your card in ${days === 1 ? 'a day' : `${days} days`}.`)
      }

      return this.checkout(this.another(paying, due))
    })
  }

  /** What switching would cost today. */
  quote(handler: string, plan: unknown, cycles: unknown): Promise<Quote> {
    return this.inTurn(handler, async () => {
      const order = this.order(plan, cycles)
      const paying = await this.switching(handler, order)
      const due = this.dueFor(paying, order)

      return {
        plan: order.plan.id,
        cycles: order.cycles,
        due,
        currency: order.plan.currency,
        until: due ? endOf(order.plan, Date.now(), order.cycles) : paying.ends,
      }
    })
  }

  /** Gets a checkout ready to move someone to another plan. */
  switch(handler: string, plan: unknown, cycles: unknown): Promise<Checkout> {
    return this.inTurn(handler, async () => {
      const order = this.order(plan, cycles)
      const paying = await this.switching(handler, order)
      const due = this.dueFor(paying, order)

      if (!due) throw new Sorry('You’ve paid for more than that plan costs. Cancel yours, then pick this one when it ends.')

      return this.checkout(
        this.payment('switch', handler, { ...order, price: due }, `kin-${randomUUID()}`, paying.deal.email, {
          subscription: paying.id,
          renews: order.price,
        }),
      )
    })
  }

  /** Cancels a plan at the end of what's been paid for, or carries on with it after all. */
  renew(handler: string, on: boolean): Promise<string> {
    return this.inTurn(handler, async () => {
      const paying = await this.caughtUp(handler)
      const who = subscriberOf(paying)

      if (on && (paying.late || paying.ends <= Date.now()))
        throw new Sorry('Your last payment didn’t go through. Pay with another card to keep your plan.')
      if (on !== paying.ending) return on ? 'Your plan carries on.' : 'You’ve already cancelled.'

      const isDone = await this.try(handler, async () => {
        if (on) return this.flutterwave!.resume(who)

        await this.flutterwave!.stop(who)

        return true
      })

      if (!isDone) throw new Sorry('We can’t use that card again. Pay with another one.')

      await this.keep(timed({ ...paying, ending: !on, deal: { ...paying.deal, stopped: !on } }))

      return on ? 'Good to have you back. Your plan carries on.' : 'You’ve cancelled. You won’t be charged again.'
    })
  }

  /** Takes in a message from Flutterwave. Returns the handler it was about, if it was about one of ours. */
  async hear(signatures: Signatures, body: string): Promise<string | null> {
    if (!this.flutterwave?.isGenuine(signatures, body)) throw new Sorry('That didn’t come from Flutterwave.')

    const reference = this.flutterwave.read(body)

    return reference ? this.look(reference) : null
  }

  /** Asks Flutterwave what has become of a payment, and acts on it. Returns whose it was. */
  async look(reference: string, by?: string): Promise<string | null> {
    const { handler, state } = (await this.store.payment(reference)) ?? {}

    if (!this.flutterwave || !handler) return null
    if (by && (by !== handler || state !== 'started' || !this.guard.take(`look ${by}`, LOOKS))) return null

    return this.inTurn(handler, async () => {
      const payment = (await this.store.payment(reference))!

      if (payment.state === 'started') {
        const charge = await this.flutterwave!.find(reference)

        if (charge) await this.settle(payment, charge)
      } else if (!payment.order) {
        const s = await this.subscription(reference)

        if (s) await this.takeRenewals(s)
      }

      return handler
    })
  }

  /** Looks at the plans that are due, gets orders from the shop to people, and asks after refunds and payments that never finished. Returns everyone it changed something for. */
  async collect(): Promise<string[]> {
    if (this.collecting) return []

    this.collecting = true

    const now = Date.now()
    const changed = new Set<string>()

    try {
      for (const { id, handler } of await this.store.claim(now, now + LEASE, AT_ONCE))
        await this.attempt(async () => {
          if (await this.inTurn(handler, () => this.collectOne(id, now))) changed.add(handler)
        })

      for (const payment of await this.store.undelivered(AT_ONCE))
        await this.attempt(() => this.inTurn(payment.handler, () => this.follow(payment)))

      if (this.flutterwave && now - this.looked >= LOOK_EVERY) {
        this.looked = now

        for (const { id } of await this.store.unfinished(now - LOOK_FOR, now - PATIENCE, AT_ONCE))
          await this.attempt(async () => {
            const handler = await this.look(id)

            if (handler && (await this.store.payment(id))?.state !== 'started') changed.add(handler)
          })

        await this.attempt(() => this.takeRefunds(now, changed))
      }
    } finally {
      this.collecting = false
    }

    return [...changed]
  }

  /** Sees whether one plan that's due was renewed, and ends it when it won't be. */
  private async collectOne(id: string, now: number): Promise<boolean> {
    let s = await this.subscription(id)

    if (!s || s.closed || (!this.flutterwave && !s.deal.stopped)) return false

    if (!s.deal.stopped) {
      const last = (await this.store.payment(s.deal.last))!

      if (last.state === 'paid' && (await this.flutterwave!.isRefunded(last.receipt, last.amount, last.currency))) {
        await this.takeBack(last)

        return true
      }

      const before = s.ends
      const charges = await this.takeRenewals(s)

      s = (await this.subscription(id))!
      if (s.ends !== before) return true

      if (!s.ending && s.until > now) {
        const hasFailed = charges.some((c) => c.state === 'failed' && c.at >= before - DAY)

        if (hasFailed && !s.late) {
          await this.keep({ ...timed({ ...s, late: now }), next: now + LEASE })

          return true
        }

        if (hasFailed || (await this.flutterwave!.isSubscribed(subscriberOf(s)))) return false
      }
    }

    await this.end(s, now)

    return true
  }

  /** Ends a plan for good, and makes sure Flutterwave won't charge for it again. */
  private async end(s: PaidSubscription, now: number) {
    const over = { ...s, ending: true, until: Math.min(s.until, now), next: now + LEASE }

    await this.keep(over)
    if (!s.deal.stopped) await this.flutterwave!.stop(subscriberOf(s))
    await this.keep({ ...over, next: null, closed: true, deal: { ...s.deal, stopped: true } })
  }

  /** Counts the renewals Flutterwave has charged for, and sends back any for a plan that's over. Returns every charge since the last one that counted. */
  private async takeRenewals(s: PaidSubscription): Promise<Charge[]> {
    const charges = await this.flutterwave!.charges(s.id, s.deal.since)
    const first = (await this.store.payment(s.id))!

    for (const charge of charges) {
      const id = `${s.id}.${charge.id}`

      if (charge.state !== 'paid' || charge.receipt === first.receipt || (await this.store.payment(id))) continue

      if (charge.amount !== s.deal.price || charge.currency !== s.deal.currency) {
        console.error(`Flutterwave charge ${charge.id} for ${s.id} isn’t what the plan costs, so it was ignored.`)
        continue
      }

      s = await this.takeRenewal(s, this.renewal(s, id, charge), charge)
    }

    return charges
  }

  private async takeRenewal(s: PaidSubscription, payment: Payment, charge: Charge): Promise<PaidSubscription> {
    const other = await this.store.paying(s.handler, Date.now())

    if (s.ending || (other && other.id !== s.id)) {
      await this.flutterwave!.refund(charge)
      await this.store.pay({ ...payment, state: 'refunded' })

      return s
    }

    const { interval, frequency, price } = s.deal
    const renewed = timed({
      ...s,
      ends: endOf({ interval, every: frequency }, charge.at),
      late: null,
      deal: { ...s.deal, since: charge.at, worth: price, last: payment.id },
    })

    await this.store.pay(payment)
    await this.keep(renewed)

    return renewed
  }

  /** Acts on what Flutterwave says about a checkout. Doing it twice changes nothing. */
  private async settle(payment: Payment, charge: Charge) {
    if (payment.state === 'paid' || charge.state !== 'paid') return

    if (charge.amount !== payment.price || charge.currency !== payment.priceCurrency)
      return console.error(`Flutterwave payment ${payment.id} isn’t what we asked for, so it was ignored.`)

    const { at, currency, amount, receipt } = charge
    const paid: Payment = { ...payment, state: 'paid', amount, currency, at, receipt }

    if (payment.order) {
      await this.store.pay(paid)

      return this.handOver(paid)
    }

    const other = await this.store.paying(payment.handler, Date.now())
    const old = payment.subscription ? await this.subscription(payment.subscription) : null
    const isTaken = other && other.id !== old?.id && other.id !== payment.id

    if (isTaken || (old && isStale(old, payment, at))) {
      await this.flutterwave!.stop({ first: charge.id, paymentPlan: payment.paymentPlan, email: payment.email })
      await this.flutterwave!.refund(charge)

      return this.store.pay({ ...paid, state: 'refunded' })
    }

    if (!(await this.subscription(payment.id))) await this.keep(this.started(payment, charge))
    await this.store.pay(paid)
    if (old && !old.closed) await this.attempt(() => this.end(old, Date.now()))
  }

  /** Makes sure an order from the shop has arrived for good. */
  private async follow(payment: Payment) {
    if (this.courier?.hasArrived(payment.id)) return this.store.arrived(payment.id)

    await this.handOver(payment)
  }

  /** Gets an order from the shop to whoever it's for, or sends the money back when they're gone. */
  private async handOver(payment: Payment) {
    const { bundle, person } = payment.order!

    if (!this.courier || this.courier.deliver(payment.id, person, bundle)) return

    const charge = await this.flutterwave!.find(payment.id)

    if (!charge) throw new Error(`Flutterwave has no payment ${payment.id} to send back.`)

    await this.flutterwave!.refund(charge)
    await this.store.pay({ ...payment, state: 'refunded' })
  }

  private async takeBack(payment: Payment) {
    if (payment.order) {
      this.courier?.sendBack(payment.id, payment.order.person)

      return this.store.pay({ ...payment, state: 'refunded' })
    }

    const s = await this.subscription(payment.kind === 'renewal' ? payment.subscription : payment.id)

    await this.store.pay({ ...payment, state: 'refunded' })
    if (s?.deal.last === payment.id && !s.closed) await this.end(s, Date.now())
  }

  /** Acts on refunds made in Flutterwave's dashboard, which carry its reference and not ours. */
  private async takeRefunds(now: number, changed: Set<string>) {
    const refunds = new Map((await this.flutterwave!.refundsSince(now - REFUNDS_FOR)).map((r) => [r.receipt, r.amount]))

    if (!refunds.size) return

    for (const { id, handler, receipt, amount, currency } of await this.store.paidWith([...refunds.keys()])) {
      if (refunds.get(receipt)! * unitsIn(currency) < amount) continue

      await this.inTurn(handler, async () => this.takeBack((await this.store.payment(id))!))
      changed.add(handler)
    }
  }

  private started(payment: Payment, { id: first, at, customer }: Charge) {
    const { email, interval, frequency, priceCurrency: currency, renews, paymentPlan } = payment

    return timed({
      id: payment.id,
      handler: payment.handler,
      plan: payment.plan,
      from: 'paid',
      cycles: payment.cycles,
      customer,
      ends: endOf({ interval, every: frequency }, at),
      ending: false,
      late: null,
      until: 0,
      closed: false,
      at: Date.now(),
      next: null,
      deal: {
        price: renews,
        currency,
        interval,
        frequency,
        since: at,
        worth: renews,
        email,
        paymentPlan,
        first,
        last: payment.id,
        stopped: false,
      },
    })
  }

  /** What's left of the old plan comes off the first payment for the new one. Gives 0 when that leaves too little to charge. */
  private dueFor(paying: PaidSubscription, { plan, price }: Order) {
    const due = price - creditOf(paying, Date.now())

    return due >= CURRENCIES[plan.currency as Currency] ? due : 0
  }

  private async checkout(payment: Payment): Promise<Checkout> {
    return this.try(payment.handler, async () => {
      const ready = payment.order ? payment : { ...payment, paymentPlan: await this.paymentPlanFor(payment) }

      await this.store.pay(ready)

      return this.flutterwave!.checkoutFor(this.bill(ready))
    })
  }

  /** Finds the Flutterwave payment plan that charges this much this often, or makes one. */
  private async paymentPlanFor({ plan, renews: amount, priceCurrency: currency, interval, frequency }: Payment) {
    const name = `Kin Singularity ${this.plans.find(plan)?.name ?? plan}`
    const price = { name, amount, currency, interval, frequency }
    const key = [this.mode, currency, amount, frequency, interval, name].join(' ')
    const known = await this.store.paymentPlan(key)

    if (known) return known

    const made = await this.flutterwave!.plan(price)

    await this.store.keepPaymentPlan(key, made)

    return made
  }

  private bill({ id, price, priceCurrency, plan, interval, frequency, order, email, paymentPlan }: Payment): Bill {
    const name = this.plans.find(plan)?.name ?? plan
    const set = order && (bundleOf(order.bundle)?.name ?? order.bundle)

    return {
      reference: id,
      email,
      amount: price,
      currency: priceCurrency,
      paymentPlan: paymentPlan || null,
      about: set ?? `${name} for ${frequency === 1 ? `a ${interval}` : periodWords({ interval, every: frequency })}`,
    }
  }

  private payment(
    kind: PaymentKind,
    handler: string,
    { plan, cycles, price }: Order,
    id: string,
    email: string,
    more: Partial<Payment> = {},
  ): Payment {
    return {
      id,
      kind,
      subscription: '',
      handler,
      plan: plan.id,
      cycles,
      ...periodOf(plan, cycles),
      price,
      renews: price,
      priceCurrency: plan.currency,
      state: 'started',
      amount: price,
      currency: plan.currency,
      at: Date.now(),
      email,
      receipt: '',
      paymentPlan: '',
      ...more,
    }
  }

  /** A checkout for what they already have, which takes its place. */
  private another({ id: subscription, handler, plan, cycles, deal }: PaidSubscription, due: number): Payment {
    const { interval, frequency, price, currency, email } = deal

    return {
      id: `kin-${randomUUID()}`,
      kind: 'card',
      subscription,
      handler,
      plan,
      cycles,
      interval,
      frequency,
      price: due,
      renews: price,
      priceCurrency: currency,
      state: 'started',
      amount: due,
      currency,
      at: Date.now(),
      email,
      receipt: '',
      paymentPlan: '',
    }
  }

  /** One more period that Flutterwave has charged for. */
  private renewal(s: PaidSubscription, id: string, { at, amount, currency, receipt }: Charge): Payment {
    const { price, paymentPlan } = s.deal

    return { ...this.another(s, price), id, kind: 'renewal', state: 'paid', at, amount, currency, receipt, paymentPlan }
  }

  private async subscription(id: string) {
    return (await this.store.subscription(id)) as PaidSubscription | null
  }

  private async paying(handler: string) {
    const paying = await this.store.paying(handler, Date.now())

    if (!paying) throw new Sorry('You aren’t paying for a plan.')

    return paying as PaidSubscription
  }

  /** What someone pays for, with any renewal we hadn't heard about yet. */
  private async caughtUp(handler: string) {
    const paying = await this.paying(handler)

    if (paying.ends <= Date.now()) await this.try(handler, () => this.takeRenewals(paying))

    return this.paying(handler)
  }

  private async switching(handler: string, order: Order) {
    const paying = await this.caughtUp(handler)

    if (paying.plan === order.plan.id && paying.cycles === order.cycles) throw new Sorry('That’s what you have now.')
    if (paying.deal.currency !== order.plan.currency)
      throw new Sorry('That plan is in another currency. You can move to it once your plan ends.')

    return paying
  }

  private order(wanted: unknown, cycles: unknown): Order {
    const plan: Plan | undefined = this.plans.offered.find((p) => p.id === wanted)
    const billing = plan && billingOf(plan).find((b) => b.cycles === cycles)

    if (!plan?.price || !billing) throw new Sorry('That plan isn’t on offer any more. Have another look.')

    return { plan, cycles: billing.cycles, price: billing.price }
  }

  private async keep(s: PaidSubscription) {
    await this.store.keep({ ...s, at: Date.now() })
    await this.memberships.refresh([s.handler])
  }

  private async try<T>(handler: string, work: () => Promise<T>): Promise<T> {
    if (!this.flutterwave) throw new Sorry('This world doesn’t take payments yet.')
    if (!this.guard.take(handler, TRIES)) throw new Sorry('That’s a lot of changes. Wait ten minutes and try again.')

    try {
      return await work()
    } catch (e) {
      console.error(e)

      throw new Sorry('We couldn’t reach our payment service. Try again in a minute.')
    }
  }

  /** Carries on with the rest when one goes wrong. */
  private async attempt(work: () => Promise<void>) {
    try {
      await work()
    } catch (e) {
      console.error('Could not collect a payment:', e)
    }
  }

  private inTurn<T>(handler: string, work: () => Promise<T>): Promise<T> {
    const turn = (this.turns.get(handler) ?? Promise.resolve()).then(work, work)
    const done = turn.then(
      () => {},
      () => {},
    )

    this.turns.set(handler, done)
    void done.then(() => this.turns.get(handler) === done && this.turns.delete(handler))

    return turn
  }
}
