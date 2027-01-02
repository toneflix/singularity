import {
  ADMIN_SEARCH_MAX,
  CYCLES_MAX,
  HANDLER_ROLE,
  periodWords,
  type HandlerFile,
  type HandlerRow,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import { HandlerFace } from '../../components/handlers/HandlerFace.tsx'
import type { AdminPages } from '../../lib/world.ts'
import { Field, Loading, Steps, Sure, useSteps, type SectionProps } from './parts.tsx'
import { dateText } from '../../lib/billing.ts'

/** How long to wait for someone to finish typing, in milliseconds. */
const PAUSE = 250

type Props = SectionProps & { pages: AdminPages }

export function Handlers(props: Props) {
  const [id] = props.rest

  return id ? <HandlerPage key={id} id={id} {...props} /> : <HandlerList {...props} />
}

function HandlerList({ ask, open, live, pages }: Props) {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [suspended, setSuspended] = useState(false)
  const steps = useSteps(`${search} ${role} ${suspended}`)
  const { listing, roles } = pages.handlers ?? {}

  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), PAUSE)

    return () => clearTimeout(t)
  }, [typed])
  useEffect(() => {
    if (live) ask({ do: 'handlers', search, role, suspended, after: steps.after })
  }, [ask, live, search, role, suspended, steps.after])

  const named = new Map(roles?.map((r) => [r.slug, r.name]))

  return (
    <>
      <div className="filters">
        <input
          type="search"
          aria-label="Search handlers"
          placeholder="Name or email"
          maxLength={ADMIN_SEARCH_MAX}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Any role</option>
          {roles?.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.name}
            </option>
          ))}
        </select>
        <Button aria-pressed={suspended} onClick={() => setSuspended(!suspended)}>
          Suspended
        </Button>
      </div>
      {!listing ? (
        <Loading />
      ) : !listing.handlers.length ? (
        <p className="panel dim">Nobody here matches that.</p>
      ) : (
        <ul className="panel rows">
          {listing.handlers.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => open(h.id)}>
                <span>
                  <strong>{h.name}</strong>
                  <span className="dim">{h.email ?? 'No email address'}</span>
                </span>
                <Marks handler={h} role={named.get(h.role) ?? h.role} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Steps steps={steps} next={listing?.next ?? null} />
    </>
  )
}

const Marks = ({ handler, role }: { handler: HandlerRow; role: string }) => (
  <span className="chips">
    {handler.suspended && <em className="chip hot">Suspended</em>}
    {handler.role !== HANDLER_ROLE && <em className="chip accent">{role}</em>}
  </span>
)

function HandlerPage({ id, ask, open, live, pages }: Props & { id: string }) {
  const file = pages.handler?.file.handler.id === id ? pages.handler.file : null

  useEffect(() => {
    if (live) ask({ do: 'handler', id })
  }, [ask, live, id])

  return (
    <>
      <Button icon="back" className="from-list" onClick={() => open()}>
        All handlers
      </Button>
      {file ? <FileBody file={file} ask={ask} /> : <Loading />}
    </>
  )
}

function FileBody({ file, ask }: { file: HandlerFile; ask: Props['ask'] }) {
  const { handler, membership, characters, roles, plans, you, mayManage } = file
  const { id, name } = handler
  const { until } = membership

  return (
    <div className="columns">
      <div className="panel">
        <h2>{name}</h2>
        <dl>
          <dt>Email</dt>
          <dd>{handler.email ?? 'None'}</dd>
          {handler.joined && (
            <>
              <dt>Joined</dt>
              <dd>{dateText(handler.joined)}</dd>
            </>
          )}
          <dt>Watches over</dt>
          <dd>{characters.map((c) => c.name).join(', ') || 'Nobody'}</dd>
          {file.bio && (
            <>
              <dt>Bio</dt>
              <dd>{file.bio}</dd>
            </>
          )}
        </dl>
        {file.picture && <HandlerFace name={name} picture={file.picture} size={96} />}
        {mayManage && (file.bio || file.picture) && (
          <Sure
            question={`Remove ${name}’s bio and picture? They can add new ones.`}
            yes="Remove them"
            onYes={() => ask({ do: 'clearProfile', id })}
          >
            Remove bio and picture
          </Sure>
        )}
        {roles.length > 0 ? (
          <Field label="Role">
            {(ids) => (
              <select {...ids} value={handler.role} onChange={(e) => ask({ do: 'setRole', id, role: e.target.value })}>
                {roles.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          you && <p className="dim">This is your own account, so another admin has to change its role.</p>
        )}
        {mayManage &&
          (handler.suspended ? (
            <>
              <p className="problem">{name} is suspended and can’t sign in.</p>
              <Button main onClick={() => ask({ do: 'suspend', id, on: false })}>
                Let them back in
              </Button>
            </>
          ) : (
            <Sure
              question={`Suspend ${name}? They’ll be signed out straight away. Their characters carry on without them, and any plan they pay for keeps renewing.`}
              yes="Suspend them"
              onYes={() => ask({ do: 'suspend', id, on: true })}
            >
              Suspend
            </Sure>
          ))}
      </div>
      <div className="panel">
        <h2>{membership.plan.name}</h2>
        <p>
          {membership.from === 'default'
            ? 'They aren’t paying for a plan.'
            : membership.from === 'given'
              ? `Given to them for free${until ? `, until ${dateText(until)}` : ''}.`
              : membership.late
                ? 'Their last payment didn’t go through. We’ll try again.'
                : until && `They pay for it. It ${membership.ending ? 'ends' : 'renews'} on ${dateText(until)}.`}
        </p>
        {plans.length > 0 && membership.from !== 'paid' && <Give file={file} ask={ask} />}
      </div>
    </div>
  )
}

/** Puts someone on a plan without them paying. */
function Give({ file: { handler, membership, plans }, ask }: { file: HandlerFile; ask: Props['ask'] }) {
  const free = plans.find((p) => p.isDefault)
  const gifts = plans.filter((p) => !p.isDefault)
  const [wanted, setWanted] = useState(gifts[0]?.id ?? '')
  const [cycles, setCycles] = useState(1)
  const plan = gifts.find((p) => p.id === wanted)

  return (
    <>
      {membership.from === 'given' && free && (
        <Sure
          question={`Take back the ${membership.plan.name} plan you gave them?`}
          yes="Take it back"
          onYes={() => ask({ do: 'give', id: handler.id, plan: free.id, cycles: 1 })}
        >
          End the gift
        </Sure>
      )}
      {plan && (
        <form
          className="give"
          onSubmit={(e) => (e.preventDefault(), ask({ do: 'give', id: handler.id, plan: plan.id, cycles }))}
        >
          <h3>Give them a plan for free</h3>
          <div className="two">
            <Field label="Plan">
              {(ids) => (
                <select {...ids} value={wanted} onChange={(e) => setWanted(e.target.value)}>
                  {gifts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={`For how many ${plan.every === 1 ? '' : `lots of ${plan.every} `}${plan.interval}s`}>
              {(ids) => (
                <input
                  {...ids}
                  type="number"
                  min={1}
                  max={CYCLES_MAX}
                  value={cycles || ''}
                  onChange={(e) => setCycles(Number(e.target.value))}
                />
              )}
            </Field>
          </div>
          <Button main type="submit" disabled={!cycles}>
            Give {plan.name} for {cycles ? periodWords(plan, cycles).replace(/^(?=[a-z])/, '1 ') : '…'}
          </Button>
        </form>
      )}
    </>
  )
}
