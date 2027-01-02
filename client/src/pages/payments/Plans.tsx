import { billingOf, moneyText, type FromClient, type Membership, type Plan } from '@singularity/shared'
import { useEffect, useRef, useState } from 'react'
import { Button, Sheet } from '../../components/ui/bits.tsx'
import { PageLink } from '../../components/site/links.tsx'
import { till } from '../../lib/till.ts'
import type { World } from '../../lib/world.ts'
import { PeriodSwitch } from '../../components/payments/PeriodSwitch.tsx'
import { PlanCard } from '../../components/payments/PlanCard.tsx'
import { dateText, usePeriod, wayOf } from '../../lib/billing.ts'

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
