import { PAYMENT_STATES, moneyText, type PaymentRow } from '@singularity/shared'
import { useEffect } from 'react'
import type { AdminPages } from '../../lib/world.ts'
import { Loading, Steps, useSteps, type SectionProps } from './parts.tsx'
import { dateText } from '../../lib/billing.ts'

const lasting = ({ interval, frequency }: NonNullable<PaymentRow['period']>) =>
  `${frequency} ${interval}${frequency === 1 ? '' : 's'}`

export function Payments({ ask, live, pages }: SectionProps & { pages: AdminPages }) {
  const steps = useSteps('')
  const page = pages.payments?.after === steps.after ? pages.payments : undefined

  useEffect(() => {
    if (live) ask({ do: 'payments', after: steps.after })
  }, [ask, live, steps.after])

  if (!page) return <Loading />
  if (!page.payments.length) return <p className="panel dim">Nobody has paid for anything yet.</p>

  return (
    <>
      <div className="panel rows">
        <table className="payments">
          <thead>
            <tr>
              <th>Handler</th>
              <th>For</th>
              <th>Date</th>
              <th className="right">Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {page.payments.map((p) => (
              <tr key={p.id}>
                <td>{p.handler}</td>
                <td>
                  {p.what}
                  {p.period && `, ${lasting(p.period)}`}
                </td>
                <td>{dateText(p.at)}</td>
                <td className="right">{moneyText(p.amount, p.currency)}</td>
                <td>
                  <em className={`chip ${p.state === 'refunded' || p.state === 'failed' ? 'hot' : ''}`}>{PAYMENT_STATES[p.state]}</em>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Steps steps={steps} next={page.next} />
    </>
  )
}
