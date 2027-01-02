import {
  CODE_LENGTH,
  HANDLER_NAME_MAX,
  HANDLER_NAME_MIN,
  PASSWORD_MAX,
  PASSWORD_MIN,
  SERVICES,
  type Entry,
  type Pass,
  type Service,
  type Ways,
} from '@singularity/shared'
import { useEffect, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { leaveFor, returned } from '../../lib/away.ts'
import { Button } from '../../components/ui/bits.tsx'
import { enter, type Answer } from '../../lib/enter.ts'
import { ServiceMark } from '../../components/accounts/ServiceMark.tsx'
import { PageLink } from '../../components/site/links.tsx'
import { socketAddress, type Settings } from '../../lib/settings.ts'
import { Night } from '../../components/accounts/Night.tsx'

type Step = 'signin' | 'signup' | 'confirm' | 'forgot' | 'reset' | 'recover' | 'join'

const STEPS = {
  signin: { title: 'Sign in', go: 'Step inside' },
  signup: { title: 'Create an account', go: 'Create my account' },
  confirm: { title: 'Check your email', go: 'Finish signing up' },
  forgot: { title: 'Get back in', go: 'Email me a code' },
  reset: { title: 'Check your email', go: 'Set my new password' },
  recover: { title: 'Get back in', go: 'Set my new password' },
  join: { title: 'Nearly there', go: 'Create my account' },
} as const satisfies Record<Step, unknown>

/** Before a world has said how it lets people in. */
const UNKNOWN: Ways = { email: false, code: false, services: [] }

const EMPTY = { name: '', email: '', password: '', code: '', recovery: '', digits: '', adult: false }

export function Waiting({ lost, onLeave }: { lost: boolean; onLeave: () => void }) {
  return (
    <Night>
      <div className="card">
        <p>{lost ? 'We can’t reach this world right now. We’ll keep trying.' : 'Opening the gates…'}</p>
        {lost && <Button onClick={onLeave}>Try another world</Button>}
      </div>
    </Night>
  )
}

function Field({
  id,
  label,
  help,
  ...rest
}: { id: string; label: string; help?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={help && `${id}-help`} autoCapitalize="none" required {...rest} />
      {help && <small id={`${id}-help`}>{help}</small>}
    </>
  )
}

/** Where handlers sign up, sign in, or find their way back. */
export function Gate({
  problem = '',
  settings,
  change,
}: {
  problem?: string
  settings: Settings
  change: (s: Partial<Settings>) => void
}) {
  const [step, setStep] = useState<Step>('signin')
  const [typed, setTyped] = useState(EMPTY)
  const [server, setServer] = useState(returned?.server ?? settings.server)
  const [ways, setWays] = useState<Ways | null>(null)
  const [wrong, setWrong] = useState(problem || returned?.problem || '')
  const [busy, setBusy] = useState(false)
  const [pass, setPass] = useState<Pass | null>(null)
  /** What to hand back with an emailed code, or after signing in somewhere else. */
  const [ticket, setTicket] = useState('')
  const [service, setService] = useState<Service>('google')

  const { email, code: needsCode, services } = ways ?? UNKNOWN
  const place = server.trim()
  const text = (key: Exclude<keyof typeof EMPTY, 'adult'>) => ({
    value: typed[key],
    onChange: (e: { target: HTMLInputElement }) => setTyped((old) => ({ ...old, [key]: e.target.value })),
  })

  const stepIn = ({ token }: Pass) => change({ server: place, token })

  const turn = (to: Step) => {
    setStep(to)
    setWrong('')
    setTyped((old) => ({ ...EMPTY, name: old.name, email: old.email }))
  }

  const follow = (answer: Answer) => {
    switch (answer.t) {
      case 'ways':
        return setWays(answer.ways)
      case 'pass':
        return answer.pass.recovery ? setPass(answer.pass) : stepIn(answer.pass)
      case 'sent':
        setTicket(answer.ticket)

        return setStep(step === 'forgot' ? 'reset' : 'confirm')
      case 'go':
        return leaveFor(answer.url, { server: place, key: answer.key, connecting: false })
      case 'newcomer':
        setService(answer.service)
        setTyped((old) => ({ ...old, name: answer.name }))

        return setStep('join')
    }
  }

  const ask = async (entry: Entry) => {
    setBusy(true)
    setWrong('')

    try {
      follow(await enter(place, entry))
    } catch (e) {
      setWrong((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Waits for a pause in the typing, then asks that world how it lets people in.
  useEffect(() => {
    let over = false

    setWays(null)
    if (!socketAddress(place)) return

    const pause = setTimeout(
      () =>
        enter(place, { t: 'ways' }).then(
          (a) => !over && a.t === 'ways' && setWays(a.ways),
          () => {},
        ),
      place === settings.server ? 0 : 600,
    )

    return () => {
      over = true
      clearTimeout(pause)
    }
  }, [place])

  useEffect(() => {
    if (!returned?.ticket || returned.connecting) return

    const { ticket, key } = returned

    returned.ticket = null
    setTicket(ticket)
    void ask({ t: 'arrive', ticket, key })
  }, [])

  const go = (e: FormEvent) => {
    e.preventDefault()

    const { name, password, code, digits, recovery, adult } = typed
    const entries: Record<Step, Entry> = {
      signin: { t: 'signin', name, password },
      signup: { t: 'signup', name, email: typed.email, password, code, adult },
      confirm: { t: 'confirm', ticket, digits },
      forgot: { t: 'forgot', email: typed.email },
      reset: { t: 'reset', ticket, digits, password },
      recover: { t: 'recover', name, recovery, password },
      join: { t: 'join', ticket, key: returned?.key ?? '', name, code, adult },
    }

    void ask(entries[step])
  }

  if (pass)
    return (
      <Night>
        <Recovery pass={pass} onDone={() => stepIn(pass)} />
      </Night>
    )

  const has = (...steps: Step[]) => steps.includes(step)
  const newcomer = has('signup', 'join')

  return (
    <Night>
      <form className="card" onSubmit={go}>
        <h2>{STEPS[step].title}</h2>
        {step === 'confirm' && (
          <p>
            We’ve sent a code to <strong>{typed.email.trim()}</strong>. It can take a minute, and it might be in your
            spam folder.
          </p>
        )}
        {step === 'reset' && (
          <p>
            If <strong>{typed.email.trim()}</strong> has an account, a code is on its way. It might be in your spam
            folder.
          </p>
        )}
        {step === 'join' && <p>You’re signed in with {SERVICES[service]}. Pick a name to go by here.</p>}
        {has('signup', 'forgot') && (email || step === 'forgot') && (
          <Field id="email" label="Your email" type="email" autoComplete="email" {...text('email')} />
        )}
        {has('signin', 'signup', 'recover', 'join') && (
          <Field
            id="name"
            label={step === 'signin' && email ? 'Your email or handler name' : 'Your handler name'}
            minLength={newcomer ? HANDLER_NAME_MIN : undefined}
            maxLength={newcomer ? HANDLER_NAME_MAX : undefined}
            autoComplete={newcomer && email ? 'nickname' : 'username'}
            {...text('name')}
          />
        )}
        {has('confirm', 'reset') && (
          <Field
            id="digits"
            label="The code from the email"
            inputMode="numeric"
            placeholder="1234 5678"
            maxLength={CODE_LENGTH + 4}
            autoComplete="one-time-code"
            autoFocus
            {...text('digits')}
          />
        )}
        {step === 'recover' && (
          <Field
            id="recovery"
            label="Your recovery code"
            placeholder="ABCD-EFGH-JKMN-PQRS-TVWX"
            autoComplete="off"
            {...text('recovery')}
          />
        )}
        {has('signin', 'signup', 'reset', 'recover') && (
          <Field
            key={step}
            id="password"
            type="password"
            label={has('reset', 'recover') ? 'Your new password' : 'Your password'}
            help={step === 'signin' ? undefined : `At least ${PASSWORD_MIN} characters`}
            minLength={step === 'signin' ? undefined : PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            autoComplete={step === 'signin' ? 'current-password' : 'new-password'}
            {...text('password')}
          />
        )}
        {newcomer && (
          <>
            {needsCode && (
              <Field
                id="code"
                label="Access code"
                help="Whoever runs this world can give you one."
                autoComplete="off"
                {...text('code')}
              />
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={typed.adult}
                onChange={(e) => setTyped((old) => ({ ...old, adult: e.target.checked }))}
                required
              />
              I’m 18 or older
            </label>
            <p className="small">
              By creating an account, you agree to our <PageLink to="terms" /> and <PageLink to="privacy" />.
            </p>
          </>
        )}
        {has('signin', 'signup') && !socketAddress(place) && <p>To get started, add a world’s address below.</p>}
        {wrong && (
          <p className="problem" role="alert">
            {wrong}
          </p>
        )}
        <Button main type="submit" className="wide" disabled={busy || !ways}>
          {busy ? 'One moment…' : STEPS[step].go}
        </Button>
        {has('signin', 'signup') && services.length > 0 && (
          <div className="services">
            <span>or</span>
            {services.map((s) => (
              <Button key={s} disabled={busy} onClick={() => ask({ t: 'leave', service: s })}>
                <ServiceMark service={s} />
                Continue with {SERVICES[s]}
              </Button>
            ))}
          </div>
        )}
        <div className="ways">
          {step === 'signin' ? (
            <>
              <Button onClick={() => turn('signup')}>Create an account</Button>
              <button type="button" className="link" onClick={() => turn(email ? 'forgot' : 'recover')}>
                I’ve forgotten my password
              </button>
            </>
          ) : (
            <>
              {step === 'forgot' && (
                <button type="button" className="link" onClick={() => turn('recover')}>
                  I have a recovery code
                </button>
              )}
              {has('confirm', 'reset') && (
                <button type="button" className="link" onClick={() => turn(step === 'confirm' ? 'signup' : 'forgot')}>
                  I didn’t get a code
                </button>
              )}
              <button type="button" className="link" onClick={() => turn('signin')}>
                {newcomer ? 'I already have an account' : 'Back to signing in'}
              </button>
            </>
          )}
        </div>
        {has('signin', 'signup') && (
          <details>
            <summary>Got an address for another world?</summary>
            <label className="sr" htmlFor="server">
              World address
            </label>
            <input
              id="server"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              placeholder="play.example.com"
              autoCapitalize="none"
              autoComplete="off"
            />
          </details>
        )}
      </form>
    </Night>
  )
}

/** Shows a recovery code the only time anyone will ever see it. */
function Recovery({ pass, onDone }: { pass: Pass; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = () =>
    navigator.clipboard?.writeText(pass.recovery!).then(
      () => setCopied(true),
      () => {},
    )

  return (
    <div className="card">
      <h2>Keep this safe, {pass.name}</h2>
      <p>
        This recovery code is the only way back in if you forget your password. We can’t show it to you again.
      </p>
      <p className="recovery">{pass.recovery}</p>
      <Button onClick={copy}>{copied ? 'Copied' : 'Copy the code'}</Button>
      <Button main className="wide" onClick={onDone}>
        I’ve saved it, let me in
      </Button>
    </div>
  )
}
