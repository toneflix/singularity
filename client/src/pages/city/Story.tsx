import type { Brewing, Calendar } from '@singularity/shared'
import { useState } from 'react'
import { Button, EventRow, Face, Sheet } from '../../components/ui/bits.tsx'
import { Told } from '../../components/ui/Told.tsx'
import type { World } from '../../lib/world.ts'

function BrewingList({
  list,
  names,
  onOpen,
}: {
  list: Brewing[]
  names: Map<string, string>
  onOpen: (id: string) => void
}) {
  if (!list.length) return <p className="card dim">Nothing’s about to blow up.</p>

  return (
    <ul className="list">
      {list.map((b) => (
        <li key={b.id}>
          <span className="duo">
            {b.who.slice(0, 2).map((id) => (
              <button
                key={id}
                type="button"
                className="plain"
                aria-label={`Open ${names.get(id)}`}
                onClick={() => onOpen(id)}
              >
                <Face id={id} name={names.get(id) ?? '?'} />
              </button>
            ))}
          </span>
          <div>
            <strong>{b.title}</strong>
            <p>
              <Told text={b.text} />
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function StoryPage({
  world,
  names,
  now,
  calendar,
  onOpen,
  onClose,
  older,
}: {
  world: World
  names: Map<string, string>
  now: number
  calendar: Calendar
  onOpen: (id: string) => void
  onClose: () => void
  older: () => void
}) {
  const [view, setView] = useState<'brewing' | 'matters' | 'all'>('matters')
  const events = world.events.filter((e) => view === 'all' || e.weight >= 3).reverse()

  return (
    <Sheet title="Story" onClose={onClose}>
      <div className="tabs" role="tablist">
        {(
          [
            ['matters', 'What matters'],
            ['brewing', 'Brewing'],
            ['all', 'Everything'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'brewing' ? (
        <BrewingList list={world.city!.brewing} names={names} onOpen={onOpen} />
      ) : events.length ? (
        <ul className="list">
          {events.map((e) => (
            <EventRow key={e.id} event={e} now={now} calendar={calendar} names={names} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="card dim">It’s quiet so far.</p>
      )}
      {view !== 'brewing' && !world.beginning && (
        <Button className="wide" onClick={older}>
          Further back
        </Button>
      )}
    </Sheet>
  )
}
