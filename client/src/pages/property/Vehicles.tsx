import {
  CITY_OWNER,
  VEHICLES,
  makeOf,
  troubleText,
  vehicleModel,
  type FromClient,
  type PersonGlance,
  type VehicleView,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button, Face, Sheet, number } from '../../components/ui/bits.tsx'
import { capital } from '../../lib/words.ts'
import { VehiclePicture } from '../../components/property/VehiclePicture.tsx'

type Show = 'hire' | 'buy' | 'all'

const TABS: { id: Show; label: string; none: string }[] = [
  { id: 'hire', label: 'To hire', none: 'Everything’s out on hire today. Try again tomorrow.' },
  { id: 'buy', label: 'For sale', none: 'The showroom’s empty. More will come in next week.' },
  { id: 'all', label: 'All', none: '' },
]

const FITS: Record<Show, (v: VehicleView) => boolean> = {
  hire: (v) => v.free,
  buy: (v) => v.asking !== null,
  all: () => true,
}

const PARTS = [
  { on: 'land', title: 'On the road' },
  { on: 'water', title: 'On the water' },
] as const

/** Every bicycle, car and boat in the city. A handler can buy one from the showroom for a character of theirs. */
export function VehiclesPage({
  vehicles,
  latest,
  mine,
  star,
  funds,
  send,
  onOpen,
  onClose,
}: {
  vehicles: VehicleView[] | null
  latest: number
  /** The grown-up characters this handler watches over. */
  mine: PersonGlance[]
  star: string
  funds: number
  send: (m: FromClient) => void
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const [show, setShow] = useState<Show>('hire')
  const [picked, setPicked] = useState(star)
  const [sure, setSure] = useState<string | null>(null)

  useEffect(() => send({ t: 'vehicles' }), [send, latest])

  const shown = vehicles?.filter(FITS[show]) ?? []
  const forWhom = mine.find((p) => p.id === picked) ?? mine[0]
  const treat = (v: VehicleView) => {
    setSure(null)
    send({ t: 'treat', id: forWhom!.id, vehicle: v.id })
  }

  return (
    <Sheet title="Getting around" onClose={onClose}>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={show === t.id}
            onClick={() => (setShow(t.id), setSure(null))}
          >
            {t.label}
          </button>
        ))}
      </div>
      {show === 'buy' && forWhom ? (
        <div className="card buy-for">
          <h3>Who’s it for?</h3>
          <div className="options">
            {mine.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === forWhom.id}
                onClick={() => (setPicked(p.id), setSure(null))}
              >
                <Face id={p.id} name={p.name} size={34} />
                {p.name}
              </button>
            ))}
          </div>
          <p className="dim">You’ve got {number(funds)} handsels to spend.</p>
        </div>
      ) : (
        <p className="dim">
          {show === 'hire'
            ? 'Your characters hire what they like. Children can only have bicycles.'
            : 'Taxis run while the driver’s at work.'}
        </p>
      )}
      {!vehicles && <p className="dim">One moment…</p>}
      {vehicles && !shown.length && <p className="card dim">{TABS.find((t) => t.id === show)!.none}</p>}
      {PARTS.map(({ on, title }) => {
        const here = shown.filter((v) => VEHICLES[v.model].on === on)

        return here.length ? (
          <section key={on}>
            <h3 className="head">{title}</h3>
            <ul className="list">
              {here.map((v) => (
                <VehicleRow key={v.id} v={v} onOpen={onOpen}>
                  {show === 'buy' &&
                    forWhom &&
                    v.owner.id === CITY_OWNER &&
                    (sure === v.id ? (
                      <span className="sure">
                        <Button main onClick={() => treat(v)}>
                          Spend {number(v.asking!)}
                        </Button>
                        <Button onClick={() => setSure(null)}>Not now</Button>
                      </span>
                    ) : (
                      <Button disabled={funds < v.asking!} onClick={() => setSure(v.id)}>
                        Buy for {forWhom.name}
                      </Button>
                    ))}
                </VehicleRow>
              ))}
            </ul>
          </section>
        ) : null
      })}
    </Sheet>
  )
}

function VehicleRow({
  v,
  onOpen,
  children,
}: {
  v: VehicleView
  onOpen: (id: string) => void
  children?: React.ReactNode
}) {
  const model = vehicleModel(v.model)

  return (
    <li className="vehicle-row">
      <VehiclePicture model={v.model} colour={v.colour} />
      <div>
        <strong>{capital(model.on === 'water' ? v.name : model.name)}</strong>
        <p className="dim">Brand: {makeOf(v).brand}</p>
        <p>{factsOf(v).join('\u00a0· ')}</p>
        <p className="chips">
          {v.free && <span className="chip">{number(v.rent)} a day</span>}
          {v.asking !== null && <span className="chip accent">{number(v.asking)} to buy</span>}
          {v.asking !== null && v.used && <span className="chip">Second hand</span>}
          {v.broken && <span className="chip hot">Needs fixing</span>}
        </p>
        <small>{whose(v)}</small>
        {children}
      </div>
      {v.user && (
        <button type="button" className="plain" aria-label={`Open ${v.user.name}`} onClick={() => onOpen(v.user!.id)}>
          <Face id={v.user.id} name={v.user.name} />
        </button>
      )}
    </li>
  )
}

/** What someone choosing would want to know. */
function factsOf({ model: id, colour }: VehicleView) {
  const { name, on, from, upkeep, sold } = vehicleModel(id)
  const make = makeOf({ model: id, colour })

  return [
    on === 'water' ? capital(name) : `${make.speed} times walking speed`,
    from < 18 ? `Ages ${from} and up` : '',
    troubleText(make),
    upkeep ? `${number(Math.ceil(make.price * upkeep))} a week to keep` : sold ? 'Free to keep' : '',
  ].filter(Boolean)
}

function whose({ owner, user, hired }: VehicleView) {
  const owned = owner.id === CITY_OWNER ? 'Owned by the city' : `Owned by ${owner.name}`

  if (!user || user.id === owner.id) return owned

  return hired ? `${owned}, on hire to ${user.name}` : `${owned}, used by ${user.name}`
}
