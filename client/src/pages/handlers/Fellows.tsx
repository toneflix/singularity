import {
  FELLOW_SEARCH_MIN,
  FELLOW_WORDS,
  HANDLER_NAME_MAX,
  type FellowPage,
  type FromClient,
  type HandlerView,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button, Face, Sheet } from '../../components/ui/bits.tsx'
import { HandlerFace } from '../../components/handlers/HandlerFace.tsx'
import type { FellowPages } from '../../lib/fellows.ts'
import { TieButtons } from '../../components/handlers/TieButtons.tsx'

type Send = (m: FromClient) => void

/** How long to wait for someone to finish typing, in milliseconds. */
const PAUSE = 250

/** The handlers this one is connected to, who's asking, and a way to find more. */
export function FellowsPage({
  pages,
  changes,
  names,
  send,
  onOpen,
  onFellow,
  onProfile,
  onClose,
}: {
  pages: FellowPages
  /** Goes up when something has changed between this handler and another. */
  changes: number
  names: Map<string, string>
  send: Send
  onOpen: (id: string) => void
  onFellow: (name: string) => void
  onProfile: (name: string) => void
  onClose: () => void
}) {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const searching = search.length >= FELLOW_SEARCH_MIN

  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), PAUSE)

    return () => clearTimeout(t)
  }, [typed])
  useEffect(() => {
    for (const list of ['asking', 'fellows', 'asked'] as const) send({ t: 'fellows', list, search: '', after: '' })
  }, [send, changes])
  useEffect(() => {
    if (searching) send({ t: 'fellows', list: 'found', search, after: '' })
  }, [send, search, searching, changes])

  const { asking, fellows, asked } = pages
  const found = pages.found?.search === search ? pages.found : undefined
  const rows = (page: FellowPage | undefined) =>
    page && (
      <>
        <ul className="list">
          {page.handlers.map((h) => (
            <HandlerRow key={h.name} handler={h} names={names} send={send} onOpen={onOpen} onFellow={onFellow} onProfile={onProfile} />
          ))}
        </ul>
        {page.next && (
          <Button
            className="wide"
            onClick={() => send({ t: 'fellows', list: page.list, search: page.search, after: page.next! })}
          >
            Show more
          </Button>
        )}
      </>
    )

  return (
    <Sheet title={FELLOW_WORDS.many} onClose={onClose}>
      <input
        type="search"
        aria-label="Find a handler by name"
        placeholder="Find a handler by name"
        maxLength={HANDLER_NAME_MAX}
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {searching ? (
        !found ? (
          <p className="dim">One moment…</p>
        ) : found.handlers.length ? (
          rows(found)
        ) : (
          <p className="card dim">No handler’s name starts with that.</p>
        )
      ) : !asking || !fellows || !asked ? (
        <p className="dim">One moment…</p>
      ) : (
        <>
          {asking.handlers.length > 0 && <h3 className="head">Waiting for your answer</h3>}
          {rows(asking)}
          {fellows.handlers.length > 0 ? (
            (asking.handlers.length > 0 || asked.handlers.length > 0) && <h3 className="head">Watching with you</h3>
          ) : (
            <p className="card dim">
              Send another handler a {FELLOW_WORDS.request}. If they say yes, you’ll both see who the other’s watching
              over and how their lives are going. Thoughts, secrets and money stay private.
            </p>
          )}
          {rows(fellows)}
          {asked.handlers.length > 0 && <h3 className="head">Requests you’ve sent</h3>}
          {rows(asked)}
        </>
      )}
    </Sheet>
  )
}

function HandlerRow({
  handler: h,
  names,
  send,
  onOpen,
  onFellow,
  onProfile,
}: {
  handler: HandlerView
  names: Map<string, string>
  send: Send
  onOpen: (id: string) => void
  onFellow: (name: string) => void
  onProfile: (name: string) => void
}) {
  if (h.tie !== 'fellow')
    return (
      <li className="handler">
        <button type="button" className="person-row" onClick={() => onProfile(h.name)}>
          <HandlerFace name={h.name} picture={h.picture} />
          <strong>{h.name}</strong>
        </button>
        <TieButtons handler={h} send={send} />
      </li>
    )

  return (
    <li className="handler">
      <button type="button" className="person-row" onClick={() => onFellow(h.name)}>
        <HandlerFace name={h.name} picture={h.picture} />
        <span>
          <strong>{h.name}</strong>
          {!h.living.length && <span>Nobody to watch over yet</span>}
        </span>
      </button>
      {h.living.length > 0 && <Watched ids={h.living} names={names} onOpen={onOpen} />}
    </li>
  )
}

function Watched({
  ids,
  names,
  onOpen,
}: {
  ids: string[]
  names: Map<string, string>
  onOpen: (id: string) => void
}) {
  return (
    <span className="watched">
      {ids.map((id) => (
        <button key={id} type="button" className="plain" aria-label={`Open ${names.get(id)}`} onClick={() => onOpen(id)}>
          <Face id={id} name={names.get(id) ?? '?'} />
        </button>
      ))}
    </span>
  )
}
