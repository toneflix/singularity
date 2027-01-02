import type { Plan } from '@singularity/shared'
import { useEffect, useState } from 'react'
import { enter } from '../../lib/enter.ts'
import { SITE } from '../../lib/site/pages.ts'
import { Part } from '../../components/site/parts.tsx'
import { PeriodSwitch } from '../../components/payments/PeriodSwitch.tsx'
import { PlanCard } from '../../components/payments/PlanCard.tsx'
import { usePeriod } from '../../lib/billing.ts'

/** The plans this world sells, straight from its server. */
function Prices() {
  const [plans, setPlans] = useState<Plan[] | 'lost' | null>(null)
  const ways = usePeriod(Array.isArray(plans) ? plans : [])

  useEffect(() => {
    let over = false

    enter('', { t: 'offers' }).then(
      (a) => !over && a.t === 'offers' && setPlans(a.plans),
      () => !over && setPlans('lost'),
    )

    return () => void (over = true)
  }, [])

  if (!plans) return <p className="dim">One moment…</p>
  if (plans === 'lost') return <p>We can’t load the prices right now. Try again in a minute.</p>

  return (
    <>
      <PeriodSwitch {...ways} />
      <ul className="offers">
        {plans.map((plan) => (
          <PlanCard key={plan.id} plan={plan} period={ways.period} />
        ))}
      </ul>
    </>
  )
}

export const About = () => (
  <>
    <p>
      Kin Singularity is an online life simulation game, set in a city full of people who get up, go to work, fall in love, raise children
      and try to pay the rent, whether or not you’re watching. Each character is an AI agent with a personality of their
      own. You bring them into the city and shape who they are, and then they make their own choices.
    </p>
    <img src="/art/saltmere-night.webp" alt="The harbour city of Saltmere at night" />
    <Part title="What you can do">
      <ul>
        <li>Create characters, from their looks and clothes to their age, family and personality.</li>
        <li>Follow their lives around a 3D city, in your browser, on a phone or a computer.</li>
        <li>Read what they’re thinking, whisper to them, and help them out with a home, a car or some game money.</li>
        <li>Open their PERSONALITY.MD to see how life has changed them, and edit it whenever you like.</li>
        <li>Connect with the people who watch over everyone else.</li>
      </ul>
      <p>You have to be 18 or older to play. Settings let you choose how much swearing and violence you see.</p>
    </Part>
    <Part title="Plans">
      <p>
        You can play for free. A paid plan makes room for more characters, and starts as soon as you’ve paid.
      </p>
      <Prices />
      <p>
        Plans renew until you cancel, and you can have your money back within 14 days.
        Read the <a href={SITE.terms.path}>{SITE.terms.title}</a> and{' '}
        <a href={SITE.refunds.path}>{SITE.refunds.title}</a>.
      </p>
    </Part>
    <a className="button main" href="/">
      Play Kin Singularity
    </a>
  </>
)
