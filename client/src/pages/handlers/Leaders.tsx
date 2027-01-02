import { STANDINGS, type FromClient, type LeaderPage, type LeaderView } from '@singularity/shared'
import { useEffect, useRef, useState } from 'react'
import { Sheet, number } from '../../components/ui/bits.tsx'
import { Pager } from '../../components/ui/finder.tsx'
import { HandlerFace } from '../../components/handlers/HandlerFace.tsx'

/** Handlers in order of how well the town thinks of their characters, a page at a time. */
export function LeadersPage({
  board,
  latest,
  send,
  onProfile,
  onClose,
}: {
  board: LeaderPage | null
  /** The newest event, so the page is asked for again when something happens. */
  latest: number
  send: (m: FromClient) => void
  onProfile: (name: string) => void
  onClose: () => void
}) {
  const [page, setPage] = useState(0)
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => send({ t: 'leaders', page }), [send, page, latest])

  const turn = (to: number) => {
    setPage(to)
    top.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <Sheet title="Leaderboard" onClose={onClose}>
      <div className="card" ref={top}>
        {board && (
          <h3>
            {board.yours
              ? `You’re number ${number(board.yours)} of ${number(board.handlers)}`
              : 'You don’t have a place yet'}
          </h3>
        )}
        <p>
          {board && !board.yours && 'You’ll get one once the town knows someone you watch over who’s 13 or older. '}
          Places depend on how well the town thinks of each handler’s characters, on average.
        </p>
      </div>
      {!board ? (
        <p className="dim">One moment…</p>
      ) : (
        <>
          <ol className="list">
            {board.leaders.map((l) => (
              <LeaderRow key={l.place} leader={l} onProfile={onProfile} />
            ))}
          </ol>
          <Pager finder={{ shown: board, turn }} />
        </>
      )}
    </Sheet>
  )
}

function LeaderRow({ leader: l, onProfile }: { leader: LeaderView; onProfile: (name: string) => void }) {
  const others = l.living - 1

  return (
    <li className={`leader ${l.yours ? 'yours' : ''}`} value={l.place}>
      <button type="button" className="person-row" onClick={() => onProfile(l.name)}>
        <b>{number(l.place)}</b>
        <HandlerFace name={l.name} picture={l.picture} />
        <span>
          <strong>{l.name}</strong>
          <span>{STANDINGS.find((s) => s.id === l.standing)!.name}</span>
          <small>
            Watches over {l.best}
            {others > 0 && ` and ${others === 1 ? 'one other' : `${number(others)} others`}`}
          </small>
        </span>
      </button>
    </li>
  )
}
