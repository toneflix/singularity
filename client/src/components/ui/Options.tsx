import type { ReactNode } from 'react'

/** A row of choices where one is picked. */
export function Options<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T | null
  options: readonly (readonly [T, string])[]
  onPick: (value: T) => void
}) {
  return (
    <div className="options" role="group" aria-label={label}>
      <strong>{label}</strong>
      <div>
        {options.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A row of colours where one is picked. */
export function Swatches<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string, colour: string])[]
  onPick: (value: T) => void
}) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      <strong>{label}</strong>
      <div>
        {options.map(([id, name, colour]) => (
          <button
            key={id}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={id === value}
            onClick={() => onPick(id)}
          >
            <i style={{ background: colour }} />
          </button>
        ))}
      </div>
    </div>
  )
}

export const Panel = ({ title, children }: { title?: string; children: ReactNode }) => (
  <div className="panel">
    {title && <h2>{title}</h2>}
    {children}
  </div>
)
