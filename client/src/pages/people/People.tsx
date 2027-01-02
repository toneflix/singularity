import {
  FELLOW_WORDS,
  PEOPLE_GROUPS,
  PLACES,
  type FromClient,
  type PeopleGroup,
  type PeoplePage as Listing,
  type PlaceId,
} from '@singularity/shared'
import { useState } from 'react'
import { Button, Sheet, number } from '../../components/ui/bits.tsx'
import { capital } from '../../lib/words.ts'
import { Pager, SearchBox, useFinder } from '../../components/ui/finder.tsx'
import { PersonRow } from '../../components/people/PersonRow.tsx'

const TABS: Record<PeopleGroup, { label: string; none: string }> = {
  watched: { label: 'Handlers’', none: 'No handler is watching over anyone yet.' },
  npcs: { label: 'NPCs', none: 'There are no NPCs in Saltmere.' },
  unassigned: { label: 'Unassigned', none: 'Everyone has a handler right now.' },
}

/** The people on this page of a search, or why there's nobody. */
function Found({ finder, none, onOpen }: { finder: ReturnType<typeof useFinder>; none: string; onOpen: (id: string) => void }) {
  const { shown } = finder

  if (!shown) return <p className="dim">One moment…</p>
  if (!shown.people.length) return <p className="card dim">{shown.search.trim() ? 'Nobody here matches that.' : none}</p>

  return (
    <>
      <ul className="list">
        {shown.people.map(({ person, handler }) => (
          <PersonRow key={person.id} p={person} handler={handler} onOpen={onOpen} />
        ))}
      </ul>
      <Pager finder={finder} />
    </>
  )
}

/** Everyone in the city, a page at a time, with a search. */
export function PeoplePage({
  listing,
  latest,
  asks,
  send,
  onOpen,
  onClose,
  onCreate,
  onAsks,
  requests,
  onFellows,
  onLeaders,
}: {
  listing: Listing | null
  latest: number
  asks: number
  send: (m: FromClient) => void
  onOpen: (id: string) => void
  onClose: () => void
  onCreate: () => void
  onAsks: () => void
  /** How many watch requests need an answer. */
  requests: number
  onFellows: () => void
  onLeaders: () => void
}) {
  const [group, setGroup] = useState<PeopleGroup>('watched')
  const finder = useFinder({ listing, latest, send, group })

  return (
    <Sheet title="People" onClose={onClose}>
      <Button main icon="plus" className="wide" onClick={onCreate}>
        Bring someone new into the world
      </Button>
      <Button icon="talk" className="wide" onClick={onAsks}>
        Questions between handlers{asks > 0 && ` (${asks})`}
      </Button>
      <Button icon="eye" className="wide" onClick={onFellows}>
        {FELLOW_WORDS.many}
        {requests > 0 && ` (${requests})`}
      </Button>
      <Button icon="star" className="wide" onClick={onLeaders}>
        Leaderboard
      </Button>
      <SearchBox finder={finder} />
      <div className="tabs" role="tablist" ref={finder.top}>
        {PEOPLE_GROUPS.map((g) => (
          <button key={g} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)}>
            {TABS[g].label} {listing && <small>{number(listing.counts[g])}</small>}
          </button>
        ))}
      </div>
      <Found finder={finder} none={TABS[group].none} onOpen={onOpen} />
    </Sheet>
  )
}

/** Everyone at one place, a page at a time, with a search. */
export function PlacePage({
  place,
  listing,
  latest,
  send,
  onOpen,
  onClose,
}: {
  place: PlaceId
  listing: Listing | null
  latest: number
  send: (m: FromClient) => void
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const finder = useFinder({ listing, latest, send, group: 'everyone', at: place })

  return (
    <Sheet title={capital(PLACES[place].name)} onClose={onClose}>
      <div ref={finder.top}>
        <SearchBox finder={finder} hint="Name, handler, job or tribe" />
      </div>
      <Found finder={finder} none="Everyone’s gone." onOpen={onOpen} />
    </Sheet>
  )
}
