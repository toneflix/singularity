import { TIES, TIES_MAX, type TieKind } from '@singularity/shared'
import { useState } from 'react'
import { Button, Face } from '../../components/ui/bits.tsx'
import { Pager, SearchBox, useFinder } from '../../components/ui/finder.tsx'
import { Icon } from '../../components/ui/icons.tsx'
import { AskFirst, asksFirst, type StepProps } from './Creator.tsx'
import { Options, Panel } from '../../components/ui/Options.tsx'

export function PeopleStep({ life, set, known, listing, send }: StepProps) {
  const [as, setAs] = useState<TieKind>(life.age < 3 ? 'sibling' : 'friend')
  const taken = new Set([...life.ties.map((t) => t.id), life.guardian?.id])
  const name = (id: string) => known.get(id)?.name ?? ''
  const hasPartner = life.ties.some((t) => t.as === 'partner')

  const kinds = (Object.entries(TIES) as [TieKind, string][]).filter(
    ([kind]) => (kind !== 'partner' || (life.age >= 18 && !hasPartner)) && (kind !== 'friend' || life.age >= 3),
  )

  const kind = kinds.some(([k]) => k === as) ? as : kinds[0]![0]
  const finder = useFinder({ listing, latest: 0, send, group: 'everyone', fits: { as: kind, age: life.age } })
  const free = (finder.shown?.people ?? []).flatMap(({ person }) => (taken.has(person.id) ? [] : person))
  const asking = life.ties.flatMap((t) => known.get(t.id) ?? []).filter(asksFirst)

  return (
    <>
      <h2 className="ask">Who do they know?</h2>
      <Panel>
        {life.guardian && (
          <div className="known">
            <Face id={life.guardian.id} name={name(life.guardian.id)} size={48} />
            <p>
              <strong>{name(life.guardian.id)}</strong>
              Looks after them
            </p>
          </div>
        )}
        {life.ties.map((t) => (
          <div key={t.id} className="known">
            <Face id={t.id} name={name(t.id)} size={48} />
            <p>
              <strong>{name(t.id)}</strong>
              {TIES[t.as]}
            </p>
            <button
              type="button"
              className="round"
              aria-label={`Remove ${name(t.id)}`}
              onClick={() => set({ ties: life.ties.filter((x) => x !== t) })}
            >
              <Icon name="minus" size={18} />
            </button>
          </div>
        ))}
        {asking.length > 0 && (
          <AskFirst>
            We’ll ask {asking.map((p) => `${p.name}’s`).join(' and ')} {asking.length === 1 ? 'handler' : 'handlers'} once
            your character arrives.
          </AskFirst>
        )}
        {!life.ties.length && !life.guardian && (
          <p className="dim">Nobody yet. Their first weeks will be harder.</p>
        )}
      </Panel>
      {life.ties.length < TIES_MAX && (
        <Panel title="Add someone">
          <Options label="They’re a" value={kind} options={kinds} onPick={setAs} />
          <div ref={finder.top}>
            <SearchBox finder={finder} />
          </div>
          {free.length ? (
            <div className="faces" role="group" aria-label="Pick someone">
              {free.map((p) => (
                <button key={p.id} type="button" onClick={() => set({ ties: [...life.ties, { id: p.id, as: kind }] })}>
                  <Face id={p.id} name={p.name} size={58} />
                  <b>{p.name}</b>
                  <span>
                    {p.age}, {asksFirst(p) ? 'ask first' : p.job}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="dim">{finder.shown ? 'Nobody in Saltmere fits that right now.' : 'One moment…'}</p>
          )}
          <Pager finder={finder} />
        </Panel>
      )}
      {life.ties.length > 0 && (
        <Button className="wide" onClick={() => set({ ties: [] })}>
          Start again with nobody
        </Button>
      )}
    </>
  )
}
