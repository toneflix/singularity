import type { AdminAsk } from '@singularity/shared'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/bits.tsx'

/** What every section of the admin area gets. */
export interface SectionProps {
  ask: (ask: AdminAsk) => void
  /** What comes after the section's name in the address. */
  rest: string[]
  open: (...rest: string[]) => void
  /** Changes whenever the connection has been made again. */
  live: boolean
}

export const Loading = () => <p className="panel dim">One moment…</p>

/** A label with something to fill in underneath. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: (ids: { id: string; 'aria-describedby'?: string }) => ReactNode
}) {
  const id = useId()

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(hint ? { 'aria-describedby': `${id}-hint` } : {}) })}
      {hint && (
        <small className="dim" id={`${id}-hint`}>
          {hint}
        </small>
      )}
    </div>
  )
}

/** Something that's either on or off, with what it means. */
export const Toggle = ({
  name,
  about,
  on,
  disabled,
  onChange,
}: {
  name: string
  about?: string
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) => (
  <button type="button" className="toggle" aria-pressed={on} disabled={disabled} onClick={() => onChange(!on)}>
    <span>
      <b>{name}</b>
      {about && <small className="dim">{about}</small>}
    </span>
    <i className="switch">
      <u />
    </i>
  </button>
)

/** Asks once more before doing something that's hard to take back. */
export function Sure({
  children,
  question,
  yes,
  onYes,
}: {
  children: ReactNode
  question: string
  yes: string
  onYes: () => void
}) {
  const [asking, setAsking] = useState(false)

  return asking ? (
    <div className="sure" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="choices">
        <Button onClick={() => setAsking(false)}>Never mind</Button>
        <Button className="danger" onClick={() => (setAsking(false), onYes())}>
          {yes}
        </Button>
      </div>
    </div>
  ) : (
    <Button onClick={() => setAsking(true)}>{children}</Button>
  )
}

/** Where someone is in a list that's read a page at a time. */
export function useSteps(key: string) {
  const [{ past, of }, set] = useState({ past: [''], of: key })
  const now = of === key ? past : ['']

  return {
    after: now.at(-1)!,
    page: now.length,
    next: (after: string) => set({ past: [...now, after], of: key }),
    back: () => set({ past: now.slice(0, -1), of: key }),
  }
}

export const Steps = ({ steps, next }: { steps: ReturnType<typeof useSteps>; next: string | null }) =>
  (steps.page > 1 || next) && (
    <nav className="pager" aria-label="Pages">
      <Button disabled={steps.page === 1} onClick={steps.back}>
        Previous
      </Button>
      <span role="status">Page {steps.page}</span>
      <Button disabled={!next} onClick={() => next && steps.next(next)}>
        Next
      </Button>
    </nav>
  )

/** Opens what has just been saved, which matters when it's new. */
export function useSaved(answer: { saved: string | null } | undefined, open: (id: string) => void) {
  const old = useRef(answer)

  useEffect(() => {
    if (answer === old.current) return

    old.current = answer
    if (answer?.saved) open(answer.saved)
  }, [answer])
}

/** A list on the left and the chosen thing on the right. Phones show one at a time. */
export const Split = ({
  chosen,
  back,
  onBack,
  list,
  children,
}: {
  /** Whether something has been chosen, and isn't only shown because there's room for it. */
  chosen: boolean
  back: string
  onBack: () => void
  list: ReactNode
  children: ReactNode
}) => (
  <div className={`split ${chosen ? 'chosen' : ''}`}>
    <div className="split-list">{list}</div>
    <div className="split-open">
      <Button icon="back" className="split-back" onClick={onBack}>
        {back}
      </Button>
      {children}
    </div>
  </div>
)
