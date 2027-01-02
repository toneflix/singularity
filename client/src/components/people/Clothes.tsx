import {
  CLOTHES,
  COLOURS,
  NEEDED,
  SLOTS,
  garmentOf,
  type Colour,
  type Garment,
  type Outfit,
  type Piece,
  type Slot,
} from '@singularity/shared'
import { useState } from 'react'
import { Button } from '../ui/bits.tsx'
import { Umbrella } from './Umbrella.tsx'
import { Options, Swatches } from '../ui/Options.tsx'
import { capital, pick } from '../../lib/words.ts'

const SLOT_NAMES: Record<Slot, string> = {
  top: 'Top',
  bottom: 'Bottoms',
  shoes: 'Shoes',
  jacket: 'Jacket',
  hat: 'Hat',
  neck: 'Neck',
  glasses: 'Glasses',
  bag: 'Bag',
  hands: 'Gloves',
  umbrella: 'Umbrella',
}

/** What can be seen on someone who's only drawn to the shoulders. */
const IN_PORTRAIT: Slot[] = ['top', 'jacket', 'hat', 'neck', 'glasses', 'umbrella']

const PALETTE = (Object.entries(COLOURS) as [Colour, (typeof COLOURS)[Colour]][]).map(
  ([id, { name, hex }]) => [id, capital(name), hex] as const,
)

const needed = (slot: Slot) => (NEEDED as readonly Slot[]).includes(slot)

const kindsOf = (slot: Slot) => Object.entries(CLOTHES[slot]) as [string, Garment][]

const anyPiece = (slot: Slot): Piece => ({ slot, kind: pick(kindsOf(slot))[0], colour: pick(PALETTE)[0] })

/** Picks each piece someone's wearing, and its colour. */
export function Clothes({
  outfit,
  whole,
  change,
}: {
  outfit: Outfit
  /** Whether they're drawn from head to toe. */
  whole: boolean
  change: (outfit: Outfit) => void
}) {
  const [slot, setSlot] = useState<Slot>('top')
  const slots = whole ? SLOTS : IN_PORTRAIT
  const piece = outfit[slot]

  const wear = (next: Piece | null) => {
    const { [slot]: _, ...rest } = outfit

    change(next ? { ...rest, [slot]: next } : rest)
  }

  const kinds = [
    ...(needed(slot) ? [] : [['', 'None'] as const]),
    ...kindsOf(slot).map(([kind, { name }]) => [kind, capital(name)] as const),
  ]

  const surprise = () =>
    change(
      Object.fromEntries(
        SLOTS.filter((s) => needed(s) || (slots.includes(s) && Math.random() < 0.35)).map((s) => [s, anyPiece(s)]),
      ),
    )

  return (
    <>
      <div className="slots" role="group" aria-label="What to change">
        {slots.map((s) => (
          <button key={s} type="button" aria-pressed={s === slot} onClick={() => setSlot(s)}>
            <i className={outfit[s] ? '' : 'none'} style={{ background: outfit[s] && COLOURS[outfit[s].colour].hex }} />
            {SLOT_NAMES[s]}
          </button>
        ))}
      </div>
      <Options
        label={SLOT_NAMES[slot]}
        value={piece?.kind ?? ''}
        options={kinds}
        onPick={(kind) => wear(kind ? { slot, kind, colour: piece?.colour ?? 'red' } : null)}
      />
      {piece && garmentOf(piece).brand && <p className="dim">Brand: {garmentOf(piece).brand}</p>}
      {piece && (
        <Swatches
          label="Colour"
          value={piece.colour}
          options={PALETTE}
          onPick={(colour) => wear({ ...piece, colour })}
        />
      )}
      {piece?.slot === 'umbrella' && (
        <p className="umbrella-note">
          <Umbrella colour={piece.colour} size={44} />
          They’ll put it up when it rains.
        </p>
      )}
      <Button icon="brush" className="wide" onClick={surprise}>
        Surprise me
      </Button>
    </>
  )
}
