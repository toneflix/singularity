import { FELLOW_WORDS, type FromClient, type HandlerView } from '@singularity/shared'
import { Button } from '../ui/bits.tsx'
import { TieButtons } from './TieButtons.tsx'

/** Who watches over the character on the screen, and a way to connect with them. */
export function Watcher({
  name,
  watcher,
  send,
  onFellow,
  onProfile,
}: {
  /** The character's name. */
  name: string
  watcher: HandlerView | null
  send: (m: FromClient) => void
  onFellow: (name: string) => void
  onProfile: (name: string) => void
}) {
  if (!watcher) return <p className="card dim">Another handler is watching over {name}.</p>

  return (
    <div className="card watcher">
      <p>
        <button type="button" className="handler-name" onClick={() => onProfile(watcher.name)}>
          {watcher.name}
        </button>{' '}
        is watching over {name}
        {watcher.tie === 'asking' && ` and has sent you a ${FELLOW_WORDS.request}`}.
      </p>
      {watcher.tie === 'fellow' ? (
        <Button onClick={() => onFellow(watcher.name)}>See who else they watch over</Button>
      ) : (
        <TieButtons handler={watcher} send={send} />
      )}
    </div>
  )
}
