import type { ReactNode } from 'react'
import { OPERATOR } from '../../lib/site/operator.ts'

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
)

/** Who runs the game, and how to reach them. */
export function Contact() {
  const { name, address, email } = OPERATOR

  if (!name && !email) return <p>The people who run this website haven’t added their contact details yet.</p>

  return (
    <address>
      {name && <strong>{name}</strong>}
      {address && <span>{address}</span>}
      {email && <a href={`mailto:${email}`}>{email}</a>}
    </address>
  )
}

export const Away = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={to} target="_blank" rel="noopener">
    {children}
  </a>
)
