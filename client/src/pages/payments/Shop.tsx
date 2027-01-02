import {
  BUNDLES,
  BUNDLE_CURRENCY,
  COLOURS,
  contentsOf,
  listText,
  moneyText,
  piecesIn,
  samePiece,
  stageOf,
  type Bundle,
  type BundleId,
  type FromClient,
  type PersonGlance,
  type RoomKind,
  type Spot,
  type Turn,
} from '@singularity/shared'
import { useEffect, useRef, useState } from 'react'
import { Button, Face, Sheet } from '../../components/ui/bits.tsx'
import { Sprite, farthestFirst, plan } from '../../components/property/Inside.tsx'
import { Figure, Portrait } from '../../components/people/Portrait.tsx'
import { SPRITES } from '../../components/property/sprites.ts'
import { PageLink } from '../../components/site/links.tsx'
import { till } from '../../lib/till.ts'
import type { World } from '../../lib/world.ts'

type Show = 'wear' | 'furnish'

const TABS: { id: Show; label: string }[] = [
  { id: 'wear', label: 'Clothes' },
  { id: 'furnish', label: 'Furniture' },
]

const WARES = Object.entries(BUNDLES) as [BundleId, Bundle][]

/** Where the furniture in each set stands in its picture: across, down, and which way it faces. */
const ROOMS: Partial<Record<BundleId, { room: RoomKind; wall: string; spots: [x: number, y: number, turn: Turn][] }>> = {
  golden_lounge: {
    room: 'lounge',
    wall: '#d8d3ea',
    spots: [
      [3, 0, 0],
      [0, 4, 1],
      [3, 3, 0],
      [1, 0, 0],
    ],
  },
  quiet_study: {
    room: 'bedroom',
    wall: '#e6dccb',
    spots: [
      [2, 0, 0],
      [3, 1, 2],
      [0, 5, 1],
      [0, 0, 0],
    ],
  },
  mint_kitchen: {
    room: 'kitchen',
    wall: '#f3e2c4',
    spots: [
      [3, 3, 0],
      [2, 3, 1],
      [5, 4, 3],
      [0, 5, 1],
    ],
  },
  playroom: {
    room: 'small',
    wall: '#cfe6ee',
    spots: [
      [2, 0, 0],
      [3, 3, 0],
      [1, 2, 0],
    ],
  },
}

/** A set of furniture, set out in a room. */
function Showroom({ id, bundle }: { id: BundleId; bundle: Bundle }) {
  const { room, wall, spots } = ROOMS[id]!
  const { width, height, box } = plan(room)
  const things = bundle.furnish.map((thing, i) => {
    const [x, y, turn] = spots[i]!
    const spot: Spot = { room: 0, x, y, turn }

    return { ...thing, id: i, spot }
  })

  return (
    <div className="room" style={{ aspectRatio: `${width} / ${height}` }}>
      <Sprite src={`room-${room}`} colour={wall} style={{ inset: 0 }} />
      {farthestFirst(things).map((t) => (
        <Sprite key={t.id} src={`${t.kind}-${t.spot.turn}`} colour={COLOURS[t.colour].hex} style={box(t).style} />
      ))}
    </div>
  )
}

/** Someone trying on a set of clothes. */
function TryOn({ person: { look, age, wearing }, bundle }: { person: PersonGlance; bundle: Bundle }) {
  const outfit = { ...wearing, ...bundle.wear }
  const isGrown = stageOf(age).id === 'adult'
  const Drawn = isGrown ? Figure : Portrait

  return (
    <div className={`try-on ${isGrown ? '' : 'bust'}`}>
      <Drawn look={look} age={age} wearing={outfit} />
    </div>
  )
}

/** Sets of clothes and furniture that handlers buy for their characters with real money. */
export function ShopPage({
  world: { shop, checkout },
  mine,
  first,
  problem,
  send,
  onClose,
}: {
  world: World
  /** The characters this handler can buy something for. */
  mine: PersonGlance[]
  /** Who to start with. */
  first: string
  /** The last thing that went wrong, if it was the last thing that happened. */
  problem: number | null
  send: (m: FromClient) => void
  onClose: () => void
}) {
  const [show, setShow] = useState<Show>('wear')
  const [picked, setPicked] = useState(first)
  const [wanted, setWanted] = useState<BundleId | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState<'paid' | 'stuck' | null>(null)
  const opened = useRef(checkout)
  const news = useRef<HTMLParagraphElement>(null)
  const person = mine.find((p) => p.id === picked) ?? mine[0]
  const selling = !!shop && shop.checkout !== 'off'

  useEffect(() => send({ t: 'plans' }), [send])
  useEffect(() => setBusy(false), [problem])
  useEffect(() => {
    if (selling) till.ready().catch(() => setTold('stuck'))
  }, [selling])

  useEffect(() => {
    if (!checkout || checkout === opened.current) return

    opened.current = checkout
    till
      .open(checkout)
      .then((paid) => {
        if (!paid) return

        setTold('paid')
        setWanted(null)
        send({ t: 'paid', reference: checkout.reference })
      })
      .catch(() => setTold('stuck'))
      .finally(() => setBusy(false))
  }, [checkout, send])

  useEffect(() => {
    void news.current?.scrollIntoView({ block: 'center' })
  }, [told])

  const order = (bundle: BundleId) => {
    setBusy(true)
    setTold(null)
    send({ t: 'order', bundle, person: person!.id, email })
  }

  const action = (id: BundleId, bundle: Bundle) => {
    const pieces = piecesIn(bundle)

    if (!selling || !person) return null

    if (pieces.length && pieces.every((x) => person.wearing[x.slot] && samePiece(person.wearing[x.slot]!, x)))
      return <p className="dim">{person.name} has it on right now.</p>

    if (wanted === id && !shop.email)
      return (
        <form className="receipt" onSubmit={(e) => (e.preventDefault(), order(id))}>
          <label htmlFor="receipt">Where should we send your receipt?</label>
          <input
            id="receipt"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button main type="submit" className="wide" disabled={busy}>
            Go to checkout
          </Button>
        </form>
      )

    return (
      <Button main className="wide" disabled={busy} onClick={() => (setWanted(id), shop.email && order(id))}>
        Get it for {person.name}
      </Button>
    )
  }

  return (
    <Sheet title="Shop" onClose={onClose}>
      {told === 'paid' && (
        <p className="card" role="status" ref={news}>
          Thank you! It’ll be at {person?.name}’s door as soon as the payment is confirmed, usually within a minute.
        </p>
      )}
      {told === 'stuck' && (
        <p className="problem" role="alert" ref={news}>
          The checkout didn’t open. Check your connection or ad blocker, then try again.
        </p>
      )}
      <div className="tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={show === id} onClick={() => setShow(id)}>
            {label}
          </button>
        ))}
      </div>
      {mine.length > 1 && (
        <div className="card buy-for">
          <h3>Who’s it for?</h3>
          <div className="options">
            {mine.map((p) => (
              <button key={p.id} type="button" aria-pressed={p === person} onClick={() => setPicked(p.id)}>
                <Face id={p.id} name={p.name} size={34} />
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {!person && <p className="card">You’ll need a character who’s three or older to buy these for.</p>}
      <ul className="wares">
        {WARES.filter(([, { furnish }]) => (furnish.length > 0) === (show === 'furnish')).map(([id, bundle]) => (
          <li key={id} className="card ware">
            {show === 'furnish' ? (
              <Showroom id={id} bundle={bundle} />
            ) : (
              person && <TryOn person={person} bundle={bundle} />
            )}
            <div>
              <div className="row">
                <h3>{bundle.name}</h3>
                <strong className="cost">{moneyText(bundle.price, BUNDLE_CURRENCY)}</strong>
              </div>
              <p className="dim">{bundle.about}</p>
            </div>
            <p>{capitalList(bundle)}</p>
            {action(id, bundle)}
          </li>
        ))}
      </ul>
      <p className="dim small">
        {shop && !selling && 'You can’t buy anything in this world yet. '}
        {shop?.checkout === 'sandbox' && 'Payments are in test mode, so no real money is taken. '}
        These colours only come from the shop. They’re just for looks, and your character decides when to wear or move
        them. You pay once. See our <PageLink to="terms" /> and <PageLink to="refunds" />.
      </p>
    </Sheet>
  )
}

function capitalList(bundle: Bundle) {
  const text = listText(contentsOf(bundle))

  return `${text[0]!.toUpperCase()}${text.slice(1)}.`
}
