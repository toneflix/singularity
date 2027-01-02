import { billingOf, periodWords, type Billing, type Plan } from '@singularity/shared'
import { useState } from 'react'

/** "1 February 2027". */
export const dateText = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** "a month" or "every 3 months". */
export function everyText(plan: Pick<Plan, 'interval' | 'every'>, cycles = 1) {
  const words = periodWords(plan, cycles)

  return /^\d/.test(words) ? `every ${words}` : `a ${words}`
}

/** The ways to pay that these plans have between them, by name, and the most each one saves. */
function periodsOf(plans: Plan[]) {
  const found = new Map<string, number[]>()

  for (const { label, discount } of plans.filter((p) => p.price > 0).flatMap(billingOf))
    found.set(label, [...(found.get(label) ?? []), discount])

  return [...found].map(([label, off]) => ({
    label,
    saves: Math.max(...off),
    upTo: new Set(off).size > 1,
  }))
}

export const wayOf = (plan: Plan, period: string): Billing => {
  const ways = billingOf(plan)

  return ways.find((w) => w.label === period) ?? ways[0]!
}

/** Keeps which way to pay is picked, for every plan at once. */
export function usePeriod(plans: Plan[], first = '') {
  const [picked, setPicked] = useState(first)
  const periods = periodsOf(plans)
  const period = periods.some((p) => p.label === picked) ? picked : (periods[0]?.label ?? '')

  return { periods, period, setPicked }
}
