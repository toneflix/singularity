import {
  billingOf,
  moneyText,
  periodWords,
  type Billing,
  type FromClient,
  type Membership,
  type Plan,
  type Quote,
} from '@singularity/shared'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Sheet } from './bits.tsx'
import { Icon } from './icons.tsx'
import { PageLink } from './site/links.tsx'
import { till } from './till.ts'
import type { World } from './world.ts'

/** "1 February 2027". */
export const dateText = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** "a month" or "every 3 months". */
export function everyText(plan: Pick<Plan, 'interval' | 'every'>, cycles = 1) {
  const words = periodWords(plan, cycles)

  return /^\d/.test(words) ? `every ${words}` : `a ${words}`
}

function standing({ from, until, ending, late }: Membership) {
  if (late) return 'Your last payment didn’t go through. Pay with another card to keep your plan.'
  if (!until) return ''
  if (ending) return `${from === 'given' ? 'A gift, yours' : 'Yours'} until ${dateText(until)}.`

  return `You’ll pay again on ${dateText(until)}.`
}

/** What someone has now, and how to stop paying for it. */
function Mine({
  mine,
  watching,
  selling,
  busy,
  send,
  onCard,
}: {
  mine: Membership
  /** How many living characters they watch over. */
  watching: number
  selling: boolean
  busy: boolean
  send: (m: FromClient) => void
  onCard: () => void
}) {
  const [doing, setDoing] = useState<'leaving' | 'card' | null>(null)
  const text = standing(mine)
  const until = mine.until && dateText(mine.until)
  const room = mine.plan.perks.characters

  useEffect(() => setDoing(null), [mine])

  return (
    <div className="card mine">
      <span className="dim">Your plan</span>
      <h2>{mine.plan.name}</h2>
      {text && <p className={mine.late ? 'owing' : 'dim'}>{text}</p>}
      <div className="usage">
        <span id="usage">Characters</span>
        <span>{room ? `${watching} of ${room}` : watching}</span>
        {room > 0 && <meter aria-labelledby="usage" max={room} value={Math.min(watching, room)} />}
      </div>
      {mine.from === 'paid' &&
        (doing ? (
          <>
            <p>
              {doing === 'leaving'
                ? `You’ll keep ${mine.plan.name} until ${until}. Everyone you watch over stays with you after that, but you can’t add more than your plan allows.`
                : mine.late
                  ? `You’ll pay for ${mine.plan.name} with the new card, starting today.`
                  : `You’ll pay for ${mine.plan.name} with the new card, starting today. What you’ve already paid for and haven’t used comes off.`}
            </p>
            <div className="choices">
              {doing === 'leaving' ? (
                <>
                  <Button onClick={() => send({ t: 'renew', on: false })}>Cancel it</Button>
                  <Button main onClick={() => setDoing(null)}>
                    Keep it
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => setDoing(null)}>Never mind</Button>
                  <Button main disabled={busy} onClick={onCard}>
                    Carry on
                  </Button>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="choices">
            {selling && (
              <Button icon="wallet" main={mine.late} onClick={() => setDoing('card')}>
                Pay with another card
              </Button>
            )}
            {mine.ending ? (
              <Button main onClick={() => send({ t: 'renew', on: true })}>
                Keep this plan
              </Button>
            ) : (
              <Button onClick={() => setDoing('leaving')}>Cancel plan</Button>
            )}
          </div>
        ))}
    </div>
  )
}

/** What a plan gives people, in words. */
function getsOf({ perks: { characters, fullMind } }: Plan) {
  const many = characters > 1 ? `${characters} characters` : 'one character'

  return [
    { text: characters ? `Watch over ${many} at once` : 'Watch over as many characters as there’s room for' },
    fullMind
      ? { text: 'Full minds', more: 'They have more to say, plan ahead and read people better.' }
      : { text: 'Basic minds', more: 'They sometimes miss a chance or get people wrong.' },
  ]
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

const wayOf = (plan: Plan, period: string): Billing => {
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

/** Picks how long to pay for at once, when there's more than one choice. */
export function PeriodSwitch({ periods, period, setPicked }: ReturnType<typeof usePeriod>) {
  if (periods.length < 2) return null

  return (
    <div className="periods" role="group" aria-label="How often to pay">
      {periods.map(({ label, saves, upTo }) => (
        <button key={label} type="button" aria-pressed={label === period} onClick={() => setPicked(label)}>
          {label}
          {saves > 0 && (
            <small>
              Save {upTo && 'up to '}
              {saves}%
            </small>
          )}
        </button>
      ))}
    </div>
  )
}

/** One plan: what it costs when paid for this way, what to do about it, and what it includes. */
export function PlanCard({ plan, period, children }: { plan: Plan; period: string; children?: ReactNode }) {
  const way = wayOf(plan, period)
  const each = Math.round(way.price / way.cycles)

  return (
    <li className={`card offer ${plan.highlighted ? 'best' : ''}`}>
      <div>
        <div className="row">
          <h3>{plan.name}</h3>
          {plan.highlighted && <em className="chip accent">Our pick</em>}
        </div>
        {plan.about && <p className="dim">{plan.about}</p>}
      </div>
      <div>
        <p className="price">
          <strong>{moneyText(each, plan.currency)}</strong>
          {plan.price > 0 && ` ${everyText(plan)}`}
        </p>
        {way.cycles > 1 && (
          <p className="dim">
            {moneyText(way.price, plan.currency)} {everyText(plan, way.cycles)}
            {way.saved > 0 && `, which saves you ${moneyText(way.saved, plan.currency)}`}
          </p>
        )}
      </div>
      {children}
      <ul className="gets">
        {getsOf(plan).map(({ text, more }) => (
          <li key={text}>
            <Icon name="check" size={20} />
            <span>
              {text}
              {more && <small>{more}</small>}
            </span>
          </li>
        ))}
      </ul>
    </li>
  )
}

/** What a handler can subscribe to, and what they have now. */
export function PlansPage({
  world: { shop, account, checkout, quote },
  watching,
  problem,
  send,
  onClose,
}: {
  world: World
  /** How many living characters they watch over. */
  watching: number
  /** The last thing that went wrong, if it was the last thing that happened. */
  problem: number | null
  send: (m: FromClient) => void
  onClose: () => void
}) {
  const mine = account?.membership ?? shop?.mine ?? null
  const paying = mine?.from === 'paid'
  const selling = !!shop && shop.checkout !== 'off'
  const sold = (shop?.plans ?? []).filter((p) => p.price > 0)
  const current = mine && billingOf(mine.plan).find((w) => w.cycles === mine.cycles)?.label
  const ways = usePeriod(sold, paying ? (current ?? '') : '')
  const [wanted, setWanted] = useState<{ plan: string; cycles: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState<'paid' | 'stuck' | null>(null)
  const [email, setEmail] = useState('')
  const old = useRef({ checkout, quote })

  useEffect(() => send({ t: 'plans' }), [send, account])
  useEffect(() => (setBusy(false), setWanted(null)), [problem, account])
  useEffect(() => setTold((t) => (t === 'paid' ? null : t)), [account])
  useEffect(() => {
    if (selling) till.ready().catch(() => setTold('stuck'))
  }, [selling])

  useEffect(() => {
    if (!checkout || checkout === old.current.checkout) return

    old.current.checkout = checkout
    till
      .open(checkout)
      .then((paid) => {
        if (!paid) return

        setTold('paid')
        send({ t: 'paid', reference: checkout.reference })
      })
      .catch(() => setTold('stuck'))
      .finally(() => setBusy(false))
  }, [checkout])

  useEffect(() => {
    if (quote !== old.current.quote) setBusy(false)
  }, [quote])

  const buy = (order: { plan: string; cycles: number }) => {
    setBusy(true)
    setTold(null)
    send({ t: 'buy', ...order, email })
  }

  const pick = (order: { plan: string; cycles: number }) => {
    setWanted(order)

    if (!paying) return shop?.email ? buy(order) : undefined

    old.current.quote = quote
    setBusy(true)
    setTold(null)
    send({ t: 'switch', ...order, sure: false })
  }

  const fresh = wanted && quote !== old.current.quote && quote?.plan === wanted.plan && quote.cycles === wanted.cycles

  const action = (plan: Plan) => {
    const { cycles, label } = wayOf(plan, ways.period)
    const order = { plan: plan.id, cycles }
    const isWanted = wanted?.plan === plan.id && wanted.cycles === cycles

    if (!selling) return null

    if (isWanted && paying && fresh)
      return (
        <div className="quote">
          {quote.due > 0 ? (
            <>
              <p>
                You’ll pay <strong>{moneyText(quote.due, quote.currency)}</strong> today, then{' '}
                {moneyText(wayOf(plan, ways.period).price, quote.currency)} on {dateText(quote.until)}. We’ve taken
                off what’s left of your current plan.
              </p>
              <div className="choices">
                <Button onClick={() => setWanted(null)}>Never mind</Button>
                <Button main disabled={busy} onClick={() => (setBusy(true), send({ t: 'switch', ...order, sure: true }))}>
                  Go to checkout
                </Button>
              </div>
            </>
          ) : (
            <>
              <p>
                You’ve already paid for more than this costs. {mine.ending ? 'You' : 'Cancel your plan, and you'} can
                pick this one when it ends on {dateText(quote.until)}.
              </p>
              <Button onClick={() => setWanted(null)}>OK</Button>
            </>
          )}
        </div>
      )

    if (isWanted && !paying && !shop.email)
      return (
        <form className="quote" onSubmit={(e) => (e.preventDefault(), buy(order))}>
          <label htmlFor="receipts">Where should we send your receipts?</label>
          <input
            id="receipts"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button main type="submit" className="wide" disabled={busy}>
            Go to checkout
          </Button>
        </form>
      )

    return (
      <Button main className="wide" disabled={busy} onClick={() => pick(order)}>
        {mine?.plan.id === plan.id && paying
          ? `Pay ${label.toLowerCase()} instead`
          : `${paying ? 'Switch to' : 'Get'} ${plan.name}`}
      </Button>
    )
  }

  /** The plan they're on is already at the top, so it's only offered again when it can be paid for another way. */
  const offered = sold.filter(
    (p) => p.id !== mine?.plan.id || (paying && wayOf(p, ways.period).cycles !== mine.cycles),
  )

  return (
    <Sheet title="Plans" onClose={onClose}>
      {!shop || !mine ? (
        <p className="dim">One moment…</p>
      ) : (
        <>
          {told === 'paid' && (
            <p className="card" role="status">
              Thank you! Your plan will change as soon as the payment is confirmed, usually within a minute.
            </p>
          )}
          {told === 'stuck' && (
            <p className="problem" role="alert">
              The checkout didn’t open. Check your connection or ad blocker, then try again.
            </p>
          )}
          <Mine
            mine={mine}
            watching={watching}
            selling={selling}
            busy={busy}
            send={send}
            onCard={() => (setBusy(true), setTold(null), send({ t: 'card' }))}
          />
          <PeriodSwitch {...ways} />
          <ul className="offers">
            {offered.map((plan) => (
              <PlanCard key={plan.id} plan={plan} period={ways.period}>
                {action(plan)}
              </PlanCard>
            ))}
          </ul>
          {selling ? (
            <p className="dim small">
              {shop.checkout === 'sandbox' && 'Payments are in test mode, so no real money is taken. '}
              Plans renew on the same card until you cancel. Flutterwave takes the payment. See our{' '}
              <PageLink to="terms" /> and <PageLink to="refunds" />.
            </p>
          ) : (
            <p className="dim small">You can’t buy a plan in this world yet.</p>
          )}
        </>
      )}
    </Sheet>
  )
}
