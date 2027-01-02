import {
  WHO_MAX,
  asFellowsSee,
  type Calendar,
  type FellowLife,
  type FromClient,
  type PersonGlance,
  type StoryEvent,
} from '@singularity/shared'
import { useEffect, useMemo, useState } from 'react'
import { PersonRow } from '../../components/people/PersonRow.tsx'
import { Button, EventRow, Sheet } from '../../components/ui/bits.tsx'

type Send = (m: FromClient) => void

/** One fellow's characters, and what they've been up to. */
export function FellowPageOf({
  name,
  life,
  changes,
  known,
  latest,
  now,
  calendar,
  names,
  send,
  onOpen,
  onProfile,
  onBack,
}: {
  name: string
  life: FellowLife | null
  changes: number
  known: ReadonlyMap<string, PersonGlance>
  /** What has happened since this handler signed in. */
  latest: StoryEvent[]
  now: number
  calendar: Calendar
  names: Map<string, string>
  send: Send
  onOpen: (id: string) => void
  onProfile: (name: string) => void
  onBack: () => void
}) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => send({ t: 'fellow', name, before: null }), [send, name, changes])

  const shown = life?.name === name ? life : null
  const theirs = useMemo(() => new Set([...(shown?.living ?? []), ...(shown?.gone ?? [])]), [shown])
  const events = useMemo(() => {
    const last = shown?.events.at(-1)?.id ?? 0
    const fresh = latest.flatMap((e) =>
      e.id > last && e.who.some((id) => theirs.has(id)) ? (asFellowsSee(e) ?? []) : [],
    )

    return [...(shown?.events ?? []), ...fresh].reverse()
  }, [shown, latest, theirs])

  const news = events[0]?.id ?? 0

  useEffect(() => {
    const ids = [...theirs]

    for (let i = 0; i < ids.length; i += WHO_MAX) send({ t: 'who', ids: ids.slice(i, i + WHO_MAX) })
  }, [send, theirs, news])

  if (!shown)
    return (
      <Sheet title={name} onClose={onBack}>
        <p className="dim">One moment…</p>
      </Sheet>
    )

  const list = [...theirs].flatMap((id) => known.get(id) ?? []).sort((a, b) => Number(b.alive) - Number(a.alive))

  return (
    <Sheet title={name} onClose={onBack}>
      <Button icon="ppl" className="wide" onClick={() => onProfile(name)}>
        Open their profile
      </Button>
      {theirs.size ? (
        <ul className="list">
          {list.map((p) => (
            <PersonRow key={p.id} p={p} handler={null} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="card dim">{name} isn’t watching over anyone yet.</p>
      )}
      {list.length > 0 && <h3 className="head">What they’ve been up to</h3>}
      {list.length > 0 && !events.length && <p className="card dim">It’s quiet so far.</p>}
      <ul className="list">
        {events.map((e) => (
          <EventRow key={e.id} event={e} now={now} calendar={calendar} names={names} onOpen={onOpen} />
        ))}
      </ul>
      {shown.more && (
        <Button className="wide" onClick={() => send({ t: 'fellow', name, before: shown.events[0]!.id })}>
          Further back
        </Button>
      )}
      {leaving ? (
        <div className="card ask-card">
          <p>You’ll stop seeing each other’s characters here. We won’t tell {name}.</p>
          <div className="two">
            <Button onClick={() => setLeaving(false)}>Keep watching</Button>
            <Button main onClick={() => (send({ t: 'tie', name, act: 'part' }), onBack())}>
              Remove {name}
            </Button>
          </div>
        </div>
      ) : (
        <Button className="wide" onClick={() => setLeaving(true)}>
          Remove {name}
        </Button>
      )}
    </Sheet>
  )
}
