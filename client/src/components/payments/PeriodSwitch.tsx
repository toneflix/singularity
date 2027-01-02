import type { usePeriod } from '../../lib/billing.ts'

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
