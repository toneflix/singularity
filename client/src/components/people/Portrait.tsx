import { COLOURS, stageOf, type Look, type Outfit, type Slot } from '@singularity/shared'
import { useEffect, useState, type CSSProperties } from 'react'
import { hairTint } from './tints.ts'

/** One picture in the stack. Anything with a colour is drawn in plain grey, then coloured in. */
interface Layer {
  src: string
  colour?: string
  /** Worn under a jacket, so only the middle shows. */
  inner?: boolean
}

const urlOf = ({ src }: Layer) => `/art/looks/${src}.webp`

const keyOf = (layers: Layer[]) => layers.map((l) => l.src + (l.colour ?? '')).join()

const seen = new Set<string>()

/** Pictures that are still on their way. */
const coming = new Map<string, Promise<void>>()

const fetched = (url: string) => {
  const known = coming.get(url)

  if (known) return known

  const arrival = new Promise<void>((done) => {
    const image = new Image()

    image.onload = image.onerror = () => {
      seen.add(url)
      coming.delete(url)
      done()
    }
    image.src = url
  })

  coming.set(url, arrival)

  return arrival
}

/** Waits for every portrait that's been asked for so far. */
export async function portraits() {
  while (coming.size) await Promise.all(coming.values())
}

/** Holds the last whole picture until every part of the next one has arrived. */
function useWhole(next: Layer[]) {
  const [shown, setShown] = useState<Layer[]>([])
  const key = keyOf(next)
  const missing = next.map(urlOf).filter((url) => !seen.has(url))

  useEffect(() => {
    let current = true

    void Promise.all(missing.map(fetched)).then(() => current && setShown(next))

    return () => {
      current = false
    }
  }, [key])

  return missing.length ? shown : next
}

function Stack({ layers, className = '', style }: { layers: Layer[]; className?: string; style?: CSSProperties }) {
  return (
    <i className={`portrait ${className}`} style={style} aria-hidden="true">
      {useWhole(layers).map((l) =>
        l.colour ? (
          <i
            key={l.src}
            className={l.inner ? 'inner' : undefined}
            style={{ '--art': `url(${urlOf(l)})`, backgroundColor: l.colour } as CSSProperties}
          />
        ) : (
          <img key={l.src} src={urlOf(l)} alt="" draggable={false} />
        ),
      )}
    </i>
  )
}

/** Turns what someone's wearing into layers, leaving out what isn't there. Umbrellas are only drawn on the map. */
const dresser = (wearing: Outfit, pictures: string) => (slot: Slot) => {
  const piece = wearing[slot]

  if (!piece) return []

  const named = piece.kind === 'apron' || !['top', 'bottom', 'shoes', 'jacket'].includes(slot)

  const inner = slot === 'top' && !!wearing.jacket && wearing.jacket.kind !== 'apron'

  return [{ src: `${pictures}${named ? '' : `${slot}-`}${piece.kind}`, colour: COLOURS[piece.colour].hex, inner }]
}

/** Someone's head and shoulders, put together from their look and their clothes. */
export function Portrait({ look, age, wearing }: { look: Look; age: number; wearing: Outfit }) {
  const { id } = stageOf(age)
  const colour = hairTint(look, age)

  if (id === 'baby') {
    const iris = look.iris === 'brown' ? [] : [{ src: `baby/iris-round-${look.iris}` }]

    return <Stack layers={[{ src: `baby/base-${look.skin}` }, ...iris, { src: 'baby/hair-fuzz', colour }]} />
  }

  const frame = id === 'adult' ? look.face : id === 'elder' ? `elder${look.face}` : id
  const put = dresser(wearing, `${frame}/`)
  const covered = wearing.hat && look.hair !== 'none'

  return (
    <Stack
      layers={[
        { src: `${frame}/base-${look.skin}` },
        ...(look.nose === 'button' ? [] : [{ src: `${frame}/nose-${look.nose}-${look.skin}` }]),
        ...(look.eyes === 'round' ? [] : [{ src: `${frame}/eyes-${look.eyes}-${look.skin}` }]),
        ...(look.iris === 'brown' ? [] : [{ src: `${frame}/iris-${look.eyes}-${look.iris}` }]),
        ...put('glasses'),
        ...put('top'),
        ...(wearing.neck?.kind === 'necklace' ? put('neck') : []),
        ...put('jacket'),
        ...put('bag'),
        ...(wearing.neck?.kind === 'scarf' ? put('neck') : []),
        ...(look.beard && frame.endsWith('strong') ? [{ src: `${frame}/beard`, colour }] : []),
        { src: `${frame}/${covered ? 'hathair' : 'hair'}-${look.hair}`, colour },
        ...put('hat'),
      ]}
    />
  )
}

const SCALE: Record<Look['height'], number> = { short: 0.92, average: 0.97, tall: 1.03 }

/** A grown-up from head to toe. */
export function Figure({ look, age, wearing }: { look: Look; age: number; wearing: Outfit }) {
  const colour = hairTint(look, age)
  const { face } = look
  const build = `${face}/${look.build}-`
  const put = dresser(wearing, build)
  const head = dresser(wearing, `${face}/body`)
  const covered = wearing.hat && look.hair !== 'none'
  const boots = wearing.shoes?.kind === 'boots'
  const tucked = boots && wearing.bottom?.kind === 'trousers'

  return (
    <Stack
      className="figure"
      style={{ scale: String(SCALE[look.height]) }}
      layers={[
        { src: `${build}skin-${look.skin}` },
        ...(wearing.shoes?.kind === 'trainers' ? [{ src: `${build}soles` }] : []),
        ...(tucked ? [] : put('shoes')),
        ...put('bottom'),
        ...(tucked ? put('shoes') : []),
        { src: `${build}arms-${look.skin}` },
        ...put('hands'),
        ...put('top'),
        ...(wearing.neck?.kind === 'necklace' ? put('neck') : []),
        ...put('jacket'),
        ...put('bag'),
        ...(wearing.neck?.kind === 'scarf' ? put('neck') : []),
        ...head('glasses'),
        ...(look.beard && face === 'strong' ? [{ src: `${face}/bodybeard`, colour }] : []),
        { src: `${face}/body${covered ? 'hathair' : 'hair'}-${look.hair}`, colour },
        ...head('hat'),
      ]}
    />
  )
}
