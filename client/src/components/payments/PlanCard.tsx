import { moneyText, type Plan } from '@singularity/shared'
import type { ReactNode } from 'react'
import { everyText, wayOf } from '../../lib/billing.ts'
import { Icon } from '../ui/icons.tsx'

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
