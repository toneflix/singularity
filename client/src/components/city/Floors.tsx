import { ROOMS, type Unit } from '@singularity/shared'
import { useState } from 'react'
import { Icon } from '../ui/icons.tsx'
import type { Peek } from '../../city/home/Indoors.ts'
import { capital } from '../../lib/words.ts'

const UP = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor']

/** What a floor is called: its room in a house, and the front doors on it everywhere else. */
function named(units: Unit[], floor: number) {
  const [first] = units as [Unit]

  return first.model === 'house' ? capital(ROOMS.house[floor]!.name) : units.map((u) => u.name.split(' ')[0]).join(' and ')
}

/** Names the building that's open, and goes up and down between its floors. */
export function Floors({
  peek: { building, floor },
  watched,
  onFloor,
}: {
  peek: Peek
  /** The homes this handler can see inside. */
  watched: ReadonlySet<string>
  onFloor: (floor: number) => void
}) {
  const [open, setOpen] = useState(false)

  if (floor === null)
    return <p className="floors private">You can look in when one of your characters, or a Fellow Watcher’s, lives here.</p>

  const units = building.floors[floor]!
  const closed = units.every((u) => !watched.has(u.id))

  return (
    <div className="floors">
      <button type="button" className="floors-name" aria-expanded={open} aria-controls="floors-list" onClick={() => setOpen(!open)}>
        {closed && (
          <span role="img" aria-label="Private">
            <Icon name="lock" size={14} />
          </span>
        )}
        <strong>{units[0]!.model === 'house' ? units[0]!.name : units.map((u) => u.name).join(', ')}</strong>
        <Icon name="down" size={14} />
      </button>
      <div id="floors-list" role="group" aria-label="Floors" hidden={!open}>
        {building.floors
          .map((on, n) => (
            <button
              key={n}
              type="button"
              className={on.some((u) => watched.has(u.id)) ? 'visible' : undefined}
              aria-pressed={n === floor}
              aria-label={`${UP[n]}, ${on.map((u) => u.name).join(' and ')}`}
              onClick={() => onFloor(n)}
            >
              {named(on, n)}
            </button>
          ))
          .reverse()}
      </div>
    </div>
  )
}
