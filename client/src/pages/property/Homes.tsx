import { CITY_OWNER, HOMES, type FromClient, type HomeView } from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Face, Sheet, number } from '../../components/ui/bits.tsx'
import { Icon } from '../../components/ui/icons.tsx'

type Show = 'rent' | 'buy' | 'all'

const TABS: { id: Show; label: string; none: string }[] = [
  { id: 'rent', label: 'To rent', none: 'Every home in Saltmere is taken. Newcomers get a bed in a shared room.' },
  { id: 'buy', label: 'For sale', none: 'Nothing’s for sale right now.' },
  { id: 'all', label: 'All', none: '' },
]

const FITS: Record<Show, (h: HomeView) => boolean> = {
  rent: (h) => !h.residents.length,
  buy: (h) => h.asking !== null,
  all: () => true,
}

const street = (h: HomeView) => h.name.replace(/^\d+ /, '')

/** Every home in the city: what's empty, what's for sale and who lives where. */
export function HomesPage({
  homes,
  latest,
  send,
  onOpen,
  onClose,
}: {
  homes: HomeView[] | null
  latest: number
  send: (m: FromClient) => void
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const [show, setShow] = useState<Show>('rent')

  useEffect(() => send({ t: 'homes' }), [send, latest])

  const shown = homes?.filter(FITS[show]) ?? []
  const streets = [...new Set(shown.map(street))]

  return (
    <Sheet title="Homes" onClose={onClose}>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={show === t.id} onClick={() => setShow(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="dim">Your characters find their own homes. A whisper might get them looking.</p>
      {!homes && <p className="dim">One moment…</p>}
      {homes && !shown.length && <p className="card dim">{TABS.find((t) => t.id === show)!.none}</p>}
      {streets.map((name) => (
        <section key={name}>
          <h3 className="head">{name}</h3>
          <ul className="list">
            {shown
              .filter((h) => street(h) === name)
              .map((h) => (
                <HomeRow key={h.id} h={h} onOpen={onOpen} />
              ))}
          </ul>
        </section>
      ))}
    </Sheet>
  )
}

function HomeRow({ h, onOpen }: { h: HomeView; onOpen: (id: string) => void }) {
  const model = HOMES[h.model]
  const ownerHome = h.residents.some((r) => r.id === h.owner.id)

  return (
    <li className="home-row">
      <i className="square">
        <Icon name="home" />
      </i>
      <div>
        <strong>{h.name}</strong>
        <p>
          A {model.name}. {model.about}.
        </p>
        <p className="chips" hidden={ownerHome && h.asking === null}>
          {!ownerHome && <span className="chip">{number(h.rent)} a week</span>}
          {h.asking !== null && <span className="chip accent">{number(h.asking)} to buy</span>}
          {h.kept && <span className="chip">Never for sale</span>}
        </p>
        <small>
          {ownerHome
            ? 'Lived in by its owner'
            : h.owner.id === CITY_OWNER
              ? 'Owned by the city'
              : `Owned by ${h.owner.name}`}
        </small>
      </div>
      {h.residents.length > 0 && (
        <span className="duo">
          {h.residents.slice(0, 2).map((r) => (
            <button
              key={r.id}
              type="button"
              className="plain"
              aria-label={`Open ${r.name}`}
              onClick={() => onOpen(r.id)}
            >
              <Face id={r.id} name={r.name} />
            </button>
          ))}
        </span>
      )}
    </li>
  )
}
