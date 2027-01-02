import { SERVICES, type FromClient, type Methods, type Service } from '@singularity/shared'
import { useEffect, useState } from 'react'
import { leaveFor } from '../../lib/away.ts'
import { Button } from '../ui/bits.tsx'
import { enter } from '../../lib/enter.ts'
import { ServiceMark } from './ServiceMark.tsx'

/** Shows how a handler can sign in, and lets them add or remove ways. */
export function SignInMethods({
  methods,
  server,
  dark,
  send,
}: {
  methods: Methods | null
  server: string
  /** Whether the theme's cards are dark. */
  dark: boolean
  send: (m: FromClient) => void
}) {
  const [problem, setProblem] = useState('')

  useEffect(() => send({ t: 'methods' }), [send])

  if (!methods) return null

  const { email, password, services, offered } = methods
  const shown = (Object.keys(SERVICES) as Service[]).filter((s) => offered.includes(s) || services.includes(s))
  const only = !password && services.length === 1

  const connect = async (service: Service) => {
    setProblem('')

    try {
      const answer = await enter(server, { t: 'leave', service })

      if (answer.t === 'go') leaveFor(answer.url, { server, key: answer.key, connecting: true })
    } catch (e) {
      setProblem((e as Error).message)
    }
  }

  if (!email && !shown.length) return null

  return (
    <div className="card methods">
      <h3>How you sign in</h3>
      <div>
        <span>
          <strong>Password</strong>
          <small>
            {password
              ? email
                ? `With ${email} or your handler name`
                : 'With your handler name'
              : email
                ? 'Not set. Sign out and choose “I’ve forgotten my password” to add one.'
                : 'Not set'}
          </small>
        </span>
      </div>
      {shown.map((s) => (
        <div key={s}>
          <ServiceMark service={s} onDark={dark} />
          <span>
            <strong>{SERVICES[s]}</strong>
            {services.includes(s) && <small>{only ? 'Connected. It’s your only way in.' : 'Connected'}</small>}
          </span>
          {services.includes(s) ? (
            !only && (
              <Button aria-label={`Remove ${SERVICES[s]}`} onClick={() => send({ t: 'disconnect', service: s })}>
                Remove
              </Button>
            )
          ) : (
            <Button main aria-label={`Connect ${SERVICES[s]}`} onClick={() => connect(s)}>
              Connect
            </Button>
          )}
        </div>
      ))}
      {problem && <p className="problem">{problem}</p>}
    </div>
  )
}
