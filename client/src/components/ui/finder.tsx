import {
  PEOPLE_SEARCH_MAX,
  type FromClient,
  type PeoplePage as Listing,
  type PeopleQuery,
} from '@singularity/shared'
import { useEffect, useRef, useState } from 'react'
import { Button } from './bits.tsx'

/** How long to wait for someone to finish typing or choosing, in milliseconds. */
const PAUSE = 250

const same = (a: PeopleQuery, b: PeopleQuery) =>
  a.group === b.group &&
  a.search === b.search &&
  (a.at ?? null) === (b.at ?? null) &&
  a.fits?.as === b.fits?.as &&
  a.fits?.age === b.fits?.age

/** Asks for people a page at a time. It starts from the first page whenever what's wanted changes. */
export function useFinder({
  listing,
  latest,
  send,
  group,
  at = null,
  fits = null,
}: {
  listing: Listing | null
  /** The newest event, so the page is asked for again when something happens. */
  latest: number
  send: (m: FromClient) => void
} & Pick<PeopleQuery, 'group' | 'at' | 'fits'>) {
  const [typed, setTyped] = useState('')
  const [asked, setAsked] = useState<PeopleQuery>({ group, search: '', page: 0, at, fits })
  const top = useRef<HTMLDivElement>(null)
  const wanted = { group, search: typed, page: 0, at, fits }
  const key = JSON.stringify(wanted)

  useEffect(() => {
    const t = setTimeout(() => setAsked((q) => (same(q, wanted) ? q : wanted)), PAUSE)

    return () => clearTimeout(t)
  }, [key])
  useEffect(() => send({ t: 'people', ...asked }), [send, asked, latest])

  const shown = listing && same(listing, wanted) ? listing : null
  const turn = (page: number) => {
    setAsked((q) => ({ ...q, page }))
    top.current?.scrollIntoView({ block: 'start' })
  }

  return { typed, setTyped, shown, turn, top }
}

export const SearchBox = ({
  finder: { typed, setTyped },
  hint = 'Name, handler, job, tribe or place',
}: {
  finder: ReturnType<typeof useFinder>
  hint?: string
}) => (
  <input
    type="search"
    aria-label="Search people"
    placeholder={hint}
    maxLength={PEOPLE_SEARCH_MAX}
    autoComplete="off"
    value={typed}
    onChange={(e) => setTyped(e.target.value)}
  />
)

/** Steps through anything that comes a page at a time. */
export const Pager = ({
  finder: { shown, turn },
}: {
  finder: { shown: { page: number; pages: number } | null; turn: (page: number) => void }
}) =>
  shown &&
  shown.pages > 1 && (
    <nav className="pager" aria-label="Pages">
      <Button disabled={!shown.page} onClick={() => turn(shown.page - 1)}>
        Previous
      </Button>
      <span role="status">
        {shown.page + 1} of {shown.pages}
      </span>
      <Button disabled={shown.page + 1 >= shown.pages} onClick={() => turn(shown.page + 1)}>
        Next
      </Button>
    </nav>
  )
