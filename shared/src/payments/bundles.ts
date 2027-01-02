import { aPiece, outfit, type Colour, type Outfit, type Piece } from '../people/clothes.ts'
import { colouredName, type FurnitureId } from '../property/belongings.ts'
import type { Currency } from './plans.ts'

/** A set of clothes or furniture that handlers buy for a character with real money. */
export interface Bundle {
  name: string
  about: string
  /** In the currency's smallest unit. */
  price: number
  wear: Outfit
  furnish: { kind: FurnitureId; colour: Colour }[]
}

export const BUNDLE_CURRENCY: Currency = 'USD'

const clothes = (name: string, about: string, price: number, wear: Outfit): Bundle => ({
  name,
  about,
  price,
  wear,
  furnish: [],
})

const furniture = (name: string, about: string, price: number, notes: string[]): Bundle => ({
  name,
  about,
  price,
  wear: {},
  furnish: notes.map((note) => {
    const [kind, colour] = note.split(' ') as [FurnitureId, Colour]

    return { kind, colour }
  }),
})

/** Everything in the shop. These do no more for anyone than the same things from the market. */
export const BUNDLES = {
  opening_night: clothes('Opening night', 'For the best table in the house.', 400, outfit({
    jacket: 'blazer gold',
    top: 'shirt midnight',
    bottom: 'trousers midnight',
    shoes: 'loafers gold',
  })),
  first_frost: clothes('First frost', 'Warm enough for the harbour in January.', 400, outfit({
    jacket: 'coat silver',
    hat: 'beanie midnight',
    neck: 'scarf midnight',
    shoes: 'boots silver',
  })),
  spring_fair: clothes('Spring fair', 'Light, and easy to dance in.', 300, outfit({
    top: 'stripes mint',
    bottom: 'skirt lilac',
    shoes: 'trainers mint',
  })),
  off_duty: clothes('Off duty', 'For days with nothing to do.', 300, outfit({
    top: 'hoodie plum',
    bottom: 'shorts midnight',
    hat: 'cap plum',
    shoes: 'trainers silver',
  })),
  golden_lounge: furniture('Golden lounge', 'A sofa people will talk about.', 600, [
    'sofa gold',
    'armchair gold',
    'rug midnight',
    'lamp gold',
  ]),
  quiet_study: furniture('Quiet study', 'Somewhere to think.', 500, [
    'desk plum',
    'chair plum',
    'bookshelf plum',
    'lamp silver',
  ]),
  mint_kitchen: furniture('Mint kitchen', 'Breakfast for two, with the radio on.', 400, [
    'table mint',
    'chair mint',
    'chair mint',
    'radio mint',
  ]),
  playroom: furniture('Playroom', 'The teddy bear is the boss.', 300, ['toy_box lilac', 'teddy lilac', 'rug lilac']),
} as const satisfies Record<string, Bundle>

export type BundleId = keyof typeof BUNDLES

export const bundleOf = (id: string): Bundle | null =>
  Object.hasOwn(BUNDLES, id) ? BUNDLES[id as BundleId] : null

export const piecesIn = ({ wear }: Bundle): Piece[] => Object.values(wear)

/** What's in a set, in words: "a gold sofa", "two mint chairs". */
export function contentsOf(bundle: Bundle) {
  const names = bundle.furnish.map(colouredName)
  const things = [...new Set(names)].map((name) =>
    names.filter((n) => n === name).length > 1 ? `two ${name}s` : `a ${name}`,
  )

  return [...piecesIn(bundle).map(aPiece), ...things]
}

/** "a gold sofa, a gold armchair and a midnight blue rug". */
export function listText(words: string[]) {
  const last = words.at(-1) ?? ''

  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${last}` : last
}
