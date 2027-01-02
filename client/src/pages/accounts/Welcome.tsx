import type { CityGlance, FromClient, PeoplePage as Listing } from '@singularity/shared'
import { Button, Face, Sheet } from '../../components/ui/bits.tsx'
import { Pager, useFinder } from '../../components/ui/finder.tsx'

/** Helps a handler with nobody to watch over find someone. */
export function Welcome({
  handler,
  listing,
  latest,
  send,
  city,
  onOpen,
  onCreate,
  onClose,
}: {
  handler: string
  listing: Listing | null
  latest: number
  send: (m: FromClient) => void
  city: CityGlance
  onOpen: (id: string) => void
  onCreate: () => void
  onClose: () => void
}) {
  const finder = useFinder({ listing, latest, send, group: 'unassigned' })
  const free = (finder.shown?.people ?? []).flatMap(({ person }) => (person.free ? person : []))

  return (
    <Sheet title={`Hello, ${handler}`} onClose={onClose}>
      <p className="card">
        Pick someone to watch over, and you’ll hear what they think, whisper to them and help them out.{' '}
        {city.slots === 1 ? 'You can watch over one person.' : `You can watch over up to ${city.slots} people at once.`}
      </p>
      <Button main icon="plus" className="wide" onClick={onCreate}>
        Bring someone new into the world
      </Button>
      {free.length > 0 && (
        <>
          <h3 className="head" ref={finder.top}>
            Or choose someone who’s already here
          </h3>
          <ul className="list">
            {free.map((p) => (
              <li key={p.id}>
                <button type="button" className="person-row" onClick={() => onOpen(p.id)}>
                  <Face id={p.id} name={p.name} />
                  <span>
                    <strong>
                      {p.name}, {p.age || 'newborn'}
                    </strong>
                    <span>{p.job}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pager finder={finder} />
        </>
      )}
    </Sheet>
  )
}
