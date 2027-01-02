import type { PersonGlance } from '@singularity/shared'
import { Face } from '../ui/bits.tsx'

/** Someone in a list, with what they're doing. */
export function PersonRow({
  p,
  handler,
  onOpen,
}: {
  p: PersonGlance
  handler: string | null
  onOpen: (id: string) => void
}) {
  return (
    <li>
      <button type="button" className="person-row" onClick={() => onOpen(p.id)}>
        <Face id={p.id} name={p.name} />
        <span>
          <strong>
            {p.name}, {p.age || 'newborn'}
          </strong>
          <span>{p.alive ? p.doing : 'Rest in peace'}</span>
          {handler && <small>Watched over by {p.yours ? 'you' : handler}</small>}
        </span>
        {p.kind === 'smart_npc' && <em className="chip">Smart</em>}
        {p.alive && p.alone && <em className="chip hot">Has nobody</em>}
        {p.alive && !p.alone && p.low && <em className="chip hot">Low on {p.low}</em>}
      </button>
    </li>
  )
}
