import { LATELY_DAYS, moneyText } from '@singularity/shared'
import { useEffect } from 'react'
import { number } from '../../components/ui/bits.tsx'
import type { AdminPages } from '../../lib/world.ts'
import { Loading, type SectionProps } from './parts.tsx'

const Tile = ({ name, value, more }: { name: string; value: string; more?: string }) => (
  <div className="panel tile">
    <span className="dim">{name}</span>
    <strong>{value}</strong>
    {more && <span>{more}</span>}
  </div>
)

export function OverviewSection({ ask, live, pages }: SectionProps & { pages: AdminPages }) {
  const overview = pages.overview?.overview

  useEffect(() => {
    if (live) ask({ do: 'overview' })
  }, [ask, live])

  if (!overview) return <Loading />

  const { handlers, characters, plans, income, checkout } = overview
  const paying = plans.reduce((n, p) => n + p.paid, 0)

  return (
    <>
      {checkout !== 'live' && (
        <p className="panel">
          {checkout === 'off'
            ? 'Nobody can buy a plan yet. Add your Flutterwave keys to the server’s settings to start selling.'
            : 'Flutterwave is in test mode, so no real money is taken.'}
        </p>
      )}
      <div className="tiles">
        <Tile
          name="Handlers"
          value={number(handlers.total)}
          more={`${number(handlers.lately)} joined in the last ${LATELY_DAYS} days`}
        />
        <Tile name="Paying for a plan" value={number(paying)} />
        <Tile
          name={`Paid in the last ${LATELY_DAYS} days`}
          value={income.map((i) => moneyText(i.amount, i.currency)).join(', ') || 'Nothing yet'}
          {...(income.length ? { more: 'Before Flutterwave’s fees' } : {})}
        />
        <Tile
          name="Characters alive"
          value={number(characters.living)}
          more={`${number(characters.watched)} with a handler, and room for ${number(characters.room)} more`}
        />
        {handlers.suspended > 0 && <Tile name="Suspended handlers" value={number(handlers.suspended)} />}
      </div>
      {plans.length > 0 && (
        <div className="panel">
          <h2>Who’s on which plan</h2>
          <table>
            <thead>
              <tr>
                <th>Plan</th>
                <th className="right">Paying</th>
                <th className="right">Given for free</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="right">{number(p.paid)}</td>
                  <td className="right">{number(p.given)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
