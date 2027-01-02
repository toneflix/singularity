export const COLOURS = {
  white: { name: 'white', hex: '#ffffff' },
  sand: { name: 'sand', hex: '#dcc59d' },
  grey: { name: 'grey', hex: '#a9adb5' },
  black: { name: 'black', hex: '#3b3a40' },
  brown: { name: 'brown', hex: '#96694a' },
  red: { name: 'red', hex: '#d9483b' },
  coral: { name: 'coral', hex: '#ff8a70' },
  yellow: { name: 'yellow', hex: '#f2b83a' },
  green: { name: 'green', hex: '#3f9a72' },
  teal: { name: 'teal', hex: '#2fa3a0' },
  blue: { name: 'pale blue', hex: '#8fc4ee' },
  denim: { name: 'denim blue', hex: '#6a8fc0' },
  navy: { name: 'navy', hex: '#3d5488' },
  purple: { name: 'purple', hex: '#8a62b8' },
  pink: { name: 'pink', hex: '#f09ab0' },
  gold: { name: 'gold', hex: '#d9a520' },
  silver: { name: 'silver', hex: '#cfd8e3' },
  midnight: { name: 'midnight blue', hex: '#26305f' },
  mint: { name: 'mint', hex: '#a5e3c4' },
  lilac: { name: 'lilac', hex: '#c9b2f0' },
  plum: { name: 'plum', hex: '#7c2f5c' },
} as const

export type Colour = keyof typeof COLOURS

/** Colours that only come from the shop. */
export const SHOP_COLOURS: readonly Colour[] = ['gold', 'silver', 'midnight', 'mint', 'lilac', 'plum']

/** What the market sells and new characters can start out with. */
export const MARKET_COLOURS = (Object.keys(COLOURS) as Colour[]).filter((c) => !SHOP_COLOURS.includes(c))

export interface Garment {
  name: string
  /** Who makes it, for the things people buy by name. */
  brand?: string
  /** Takes "these" instead of "this", such as shorts. */
  many?: boolean
  price: number
  /** 0 is for lazing about, 3 is for a job interview. */
  smart: number
  /** 0 is next to nothing, 5 is a winter coat. */
  warmth: number
  /** How much rain it keeps off, from 0 to 1. */
  dry: number
}

const garment = (
  name: string,
  price: number,
  smart: number,
  warmth: number,
  { many = false, dry = 0, brand }: { many?: boolean; dry?: number; brand?: string } = {},
): Garment => ({ name, price, smart, warmth, many, dry, brand })

const MANY = { many: true }

/** Everything anyone can wear, by where it goes. */
export const CLOTHES = {
  top: {
    tee: garment('T-shirt', 18, 0, 1),
    stripes: garment('striped top', 24, 1, 2),
    shirt: garment('shirt', 34, 3, 2),
    sweater: garment('sweater', 38, 1, 4),
    hoodie: garment('hoodie', 36, 0, 4),
  },
  bottom: {
    trousers: garment('trousers', 36, 2, 2, MANY),
    wide: garment('wide trousers', 40, 2, 2, MANY),
    shorts: garment('shorts', 22, 0, 0, MANY),
    skirt: garment('skirt', 32, 2, 1),
    long: garment('long skirt', 42, 2, 2),
  },
  shoes: {
    trainers: garment('trainers', 45, 0, 1, { many: true, brand: 'Takanda' }),
    loafers: garment('loafers', 55, 3, 1, MANY),
    boots: garment('boots', 65, 1, 2, MANY),
  },
  jacket: {
    bomber: garment('bomber jacket', 75, 1, 3),
    blazer: garment('blazer', 90, 3, 2),
    coat: garment('long coat', 110, 2, 5, { dry: 0.35 }),
    raincoat: garment('raincoat', 70, 1, 3, { dry: 0.9 }),
    apron: garment('apron', 16, 0, 0),
  },
  hat: {
    cap: garment('cap', 18, 0, 0),
    beanie: garment('beanie', 16, 0, 2),
  },
  neck: {
    scarf: garment('scarf', 20, 1, 2),
    necklace: garment('necklace', 60, 2, 0),
  },
  glasses: {
    glasses: garment('glasses', 40, 1, 0, MANY),
  },
  bag: {
    bag: garment('shoulder bag', 48, 1, 0, { brand: 'Adoluz' }),
  },
  hands: {
    gloves: garment('gloves', 14, 1, 1, MANY),
  },
  umbrella: {
    umbrella: garment('umbrella', 22, 1, 0, { dry: 0.85 }),
  },
} as const satisfies Record<string, Record<string, Garment>>

export type Slot = keyof typeof CLOTHES

export const SLOTS = Object.keys(CLOTHES) as Slot[]

/** What nobody goes out without. */
export const NEEDED = ['top', 'bottom', 'shoes'] as const satisfies Slot[]

export interface Piece {
  slot: Slot
  kind: string
  colour: Colour
}

export type Outfit = Partial<Record<Slot, Piece>>

/** Something someone owns, and how good they feel in it. */
export interface Owned extends Piece {
  /** From -5 (never again) to 5 (a favourite). Compliments and insults move it. */
  liked: number
  /** The payment it was bought with in the shop. It's theirs for good, so it's never given away or thrown out. */
  parcel?: string
}

export const garmentOf = (piece: Piece): Garment => (CLOTHES[piece.slot] as Record<string, Garment>)[piece.kind]!

/** "red coat", "denim blue shorts". */
export const pieceName = (piece: Piece) => `${COLOURS[piece.colour].name} ${garmentOf(piece).name}`

/** "a red coat", "denim blue shorts". */
export function aPiece(piece: Piece) {
  const name = pieceName(piece)

  return garmentOf(piece).many ? name : `a ${name}`
}

export const warmthOf = (wearing: Outfit) =>
  Object.values(wearing).reduce((sum, piece) => sum + garmentOf(piece).warmth, 0)

export const samePiece = (a: Piece, b: Piece) => a.slot === b.slot && a.kind === b.kind && a.colour === b.colour

/** Whether something is a piece of clothing that anyone can have. */
export function isPiece(value: unknown, slot: Slot): value is Piece {
  if (!value || typeof value !== 'object') return false

  const piece = value as Piece

  return (
    piece.slot === slot &&
    typeof piece.kind === 'string' &&
    typeof piece.colour === 'string' &&
    Object.hasOwn(CLOTHES[slot], piece.kind) &&
    MARKET_COLOURS.includes(piece.colour)
  )
}

/** Puts an outfit together from short notes, such as `{ top: 'tee red' }`. */
export function outfit(notes: Partial<Record<Slot, string>>): Outfit {
  return Object.fromEntries(
    (Object.entries(notes) as [Slot, string][]).map(([slot, note]) => {
      const [kind, colour] = note.split(' ') as [string, Colour]

      return [slot, { slot, kind, colour }]
    }),
  )
}

export const PLAIN_OUTFIT = outfit({ top: 'sweater coral', bottom: 'trousers navy', shoes: 'trainers white' })
