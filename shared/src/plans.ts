/** Everything a plan can include. A limit of 0 means as many as the world has room for. */
export const PERKS = {
  characters: { type: 'limit', name: 'Characters at once', about: 'How many living characters they can watch over.', without: 1 },
  fullMind: { type: 'toggle', name: 'Full minds', about: 'Their characters think with the better AI model.', without: false },
} as const

export type PerkName = keyof typeof PERKS
export type PlanPerks = { [K in PerkName]: (typeof PERKS)[K]['type'] extends 'limit' ? number : boolean }

export const INTERVALS = ['day', 'week', 'month', 'year'] as const
export type Interval = (typeof INTERVALS)[number]

/** What people can pay in, and the least they can pay at once, in the smallest unit. */
export const CURRENCIES = {
  USD: 200,
  NGN: 5000,
  GHS: 10,
  KES: 300,
  ZAR: 100,
  XOF: 1,
} as const
export type Currency = keyof typeof CURRENCIES

export const PLAN_NAME_MAX = 40
export const PLAN_ABOUT_MAX = 160
export const PLANS_MAX = 50
export const BULK_MAX = 6
export const CYCLES_MAX = 60
export const PRICE_MAX = 100_000_000
/** The most characters a plan can promise. */
export const PLAN_CHARACTERS_MAX = 500

/** Paying for several periods at once, such as 12 months for 20% less. */
export interface Bulk {
  cycles: number
  /** Percent off, from 0 to 90. */
  discount: number
  /** What people see. Empty uses a name made from the period, such as "Yearly". */
  name: string
}

export interface PlanDraft {
  name: string
  about: string
  /** The price of one period, in the currency's smallest unit. */
  price: number
  currency: Currency
  interval: Interval
  /** How many intervals one period lasts. */
  every: number
  bulk: Bulk[]
  perks: PlanPerks
  /** What handlers have when they aren't paying for anything. There's always exactly one. */
  isDefault: boolean
  /** Whether people can buy it. */
  active: boolean
  /** Only given by admins, and never shown to anyone else. */
  hidden: boolean
  highlighted: boolean
  /** Lower comes first. */
  sort: number
}

export interface Plan extends PlanDraft {
  id: string
}

/** One way to pay for a plan. */
export interface Billing {
  cycles: number
  discount: number
  label: string
  /** For the whole period, after the discount. */
  price: number
  saved: number
}

const MONTHS: Partial<Record<Interval, number>> = { month: 1, year: 12 }

const NAMES: Record<string, string> = {
  'day 1': 'Daily',
  'week 1': 'Weekly',
  'month 1': 'Monthly',
  'month 3': 'Every 3 months',
  'month 6': 'Every 6 months',
  'year 1': 'Yearly',
}

/** How long some periods of a plan last together, in the largest unit that fits. */
export function periodOf({ interval, every }: Pick<Plan, 'interval' | 'every'>, cycles = 1): {
  interval: Interval
  frequency: number
} {
  const months = (MONTHS[interval] ?? 0) * every * cycles

  return months && months % 12 === 0
    ? { interval: 'year', frequency: months / 12 }
    : { interval, frequency: every * cycles }
}

/** "month", "3 months" or "year". */
export function periodWords(plan: Pick<Plan, 'interval' | 'every'>, cycles = 1) {
  const { interval, frequency } = periodOf(plan, cycles)

  return frequency === 1 ? interval : `${frequency} ${interval}s`
}

/** When something that starts at `from` and lasts some periods ends. Months keep to the end of short ones. */
export function endOf(plan: Pick<Plan, 'interval' | 'every'>, from: number, cycles = 1) {
  const { interval, frequency } = periodOf(plan, cycles)
  const months = MONTHS[interval]
  const end = new Date(from)

  if (!months) {
    end.setUTCDate(end.getUTCDate() + frequency * (interval === 'week' ? 7 : 1))

    return end.getTime()
  }

  const day = end.getUTCDate()

  end.setUTCMonth(end.getUTCMonth() + months * frequency)
  if (end.getUTCDate() !== day) end.setUTCDate(0)

  return end.getTime()
}

/** Every way to pay for a plan, shortest first. */
export function billingOf(plan: Pick<Plan, 'price' | 'interval' | 'every' | 'bulk'>): Billing[] {
  return [{ cycles: 1, discount: 0, name: '' }, ...plan.bulk]
    .sort((a, b) => a.cycles - b.cycles)
    .map(({ cycles, discount, name }) => {
      const full = plan.price * cycles
      const price = Math.round((full * (100 - discount)) / 100)
      const { interval, frequency } = periodOf(plan, cycles)
      const label = name || NAMES[`${interval} ${frequency}`] || `Every ${frequency} ${interval}s`

      return { cycles, discount, label, price, saved: full - price }
    })
}

/** How many smallest units make one of a currency. */
export const unitsIn = (currency: string) =>
  10 ** (new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2)

/** "$8" or "$76.80". */
export function moneyText(amount: number, currency: string) {
  const value = amount / unitsIn(currency)

  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    ...(Number.isInteger(value) ? { maximumFractionDigits: 0 } : {}),
  }).format(value)
}

/** The plan a handler is on now. */
export interface Membership {
  plan: Plan
  from: 'default' | 'paid' | 'given'
  /** How many periods they pay for at once. */
  cycles: number
  /** When it ends, or when they pay again. */
  until: number | null
  /** It ends then, because they've cancelled or it was a gift. */
  ending: boolean
  /** Their last payment didn't go through. */
  late: boolean
}

/** A checkout that's ready to open. */
export interface Checkout {
  /** Our own id for the payment. */
  reference: string
  /** Flutterwave's public key. */
  key: string
  /** In the currency's main unit, such as dollars. */
  amount: number
  currency: string
  email: string
  /** The payment plan that renews it, or null when it's paid for once. */
  paymentPlan: number | null
  /** What it's for, in words. */
  about: string
  /** What the payment relay knows us by. */
  app: string
}

export interface Shop {
  plans: Plan[]
  mine: Membership
  /** Whether this world takes payments, and if they're real. */
  checkout: 'off' | 'sandbox' | 'live'
  /** Where receipts go, or null when the account has no address. */
  email: string | null
}

/** What changing plan would cost right now. */
export interface Quote {
  plan: string
  cycles: number
  /** To pay now, or 0 when what's left of their plan is worth too much to switch yet. */
  due: number
  currency: string
  /** When they'd pay again, or when their plan ends if they can't switch yet. */
  until: number
}
