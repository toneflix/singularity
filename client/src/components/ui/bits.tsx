import {
  HOUR,
  clockText,
  dayOf,
  weekday,
  type Calendar,
  type NeedName,
  type PersonGlance,
  type StoryEvent,
} from '@singularity/shared'
import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { Icon, type IconName } from './icons.tsx'
import { Portrait } from '../people/Portrait.tsx'
import { Told } from './Told.tsx'

/** Asks who someone is when they haven’t been seen yet. */
export const Wonder = createContext<(id: string) => void>(() => {})

/** What everyone looks like right now, by id. */
export const Looks = createContext<ReadonlyMap<string, Pick<PersonGlance, 'look' | 'age' | 'wearing'>>>(new Map())

/** Finds out who someone is, if nobody knows yet. */
export function useWonder(id: string | undefined) {
  const missing = !useContext(Looks).has(id ?? '')
  const wonder = useContext(Wonder)

  useEffect(() => {
    if (id && missing) wonder(id)
  }, [id, missing, wonder])
}

/** Someone's portrait, or their initial. */
export function Face({
  id,
  name,
  size = 44,
  className = '',
}: {
  id: string
  name: string
  size?: number
  className?: string
}) {
  const made = useContext(Looks).get(id)

  useWonder(id)

  if (made)
    return (
      <i className={`face ${className}`} style={{ width: size, height: size }}>
        <Portrait look={made.look} age={made.age} wearing={made.wearing} />
      </i>
    )

  return (
    <span className={`face initial ${className}`} style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name[0]}
    </span>
  )
}

export const NEEDS: { key: NeedName; label: string; icon: IconName }[] = [
  { key: 'food', label: 'Food', icon: 'food' },
  { key: 'rest', label: 'Rest', icon: 'rest' },
  { key: 'company', label: 'Company', icon: 'love' },
  { key: 'calm', label: 'Calm', icon: 'safe' },
]

export function Need({ need, value }: { need: (typeof NEEDS)[number]; value: number }) {
  const low = value < 25

  return (
    <div
      className={`need ${low ? 'low' : ''}`}
      role="img"
      aria-label={`${need.label}: ${value} out of 100`}
      title={need.label}
    >
      <svg width="58" height="58" viewBox="0 0 58 58">
        <circle
          cx="29"
          cy="29"
          r="24"
          fill={`var(${low ? '--hot' : '--panel'})`}
          stroke="var(--line)"
          strokeWidth="9"
        />
        <circle cx="29" cy="29" r="24" fill="none" stroke="var(--panel2)" strokeWidth="6" />
        <circle
          cx="29"
          cy="29"
          r="24"
          fill="none"
          stroke={`var(${low ? '--hot' : '--ok'})`}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${1.508 * value} 151`}
          transform="rotate(-90 29 29)"
        />
      </svg>
      <Icon name={need.icon} size={23} />
    </div>
  )
}

export const Button = ({
  children,
  icon,
  main,
  ...rest
}: { children: ReactNode; icon?: IconName; main?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...rest} className={`button ${main ? 'main' : ''} ${rest.className ?? ''}`}>
    {icon && <Icon name={icon} size={18} />}
    {children}
  </button>
)

export function Sheet({
  title,
  onClose,
  children,
  extra,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  extra?: ReactNode
}) {
  return (
    <section className="sheet" aria-label={title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header>
        <button type="button" className="round" aria-label="Back to the city" onClick={onClose} autoFocus>
          <Icon name="back" />
        </button>
        <h1>{title}</h1>
        {extra}
      </header>
      <div className="scroll">{children}</div>
    </section>
  )
}

export function when(now: number, at: number, calendar: Calendar) {
  const days = dayOf(now) - dayOf(at)
  const time = clockText(at)

  return days === 0
    ? time
    : days === 1
      ? `Yesterday, ${time}`
      : days < 7
        ? `${weekday(at)}, ${time}`
        : calendar.dateText(at)
}

export const daysAgo = (now: number, at: number) => {
  const days = Math.floor((now - at) / (24 * HOUR))

  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

export const number = (n: number) => Math.round(n).toLocaleString('en')

const EVENT_ICON: Record<StoryEvent['kind'], IconName> = {
  talk: 'talk',
  money: 'wallet',
  work: 'work',
  faith: 'eye',
  trouble: 'warn',
  change: 'bolt',
  news: 'star',
  love: 'love',
  fun: 'beach',
}

export function EventRow({
  event,
  now,
  calendar,
  names,
  onOpen,
}: {
  event: StoryEvent
  now: number
  calendar: Calendar
  names: Map<string, string>
  onOpen: (id: string) => void
}) {
  const who = event.who[0]

  useWonder(who)

  return (
    <li className={`event w${event.weight}`}>
      {who && names.has(who) ? (
        <button type="button" className="plain" aria-label={`Open ${names.get(who)}`} onClick={() => onOpen(who)}>
          <Face id={who} name={names.get(who)!} />
        </button>
      ) : (
        <i className="square">
          <Icon name={EVENT_ICON[event.kind]} />
        </i>
      )}
      <div>
        <strong>{event.title}</strong>
        <p>
          <Told text={event.text} />
        </p>
        {event.because && (
          <p className="because">
            <Told text={event.because} />
          </p>
        )}
        <small>{when(now, event.at, calendar)}</small>
      </div>
    </li>
  )
}
