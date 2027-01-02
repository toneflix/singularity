import { COLOURS, LOOKS, stageOf, type Colour, type Look, type Outfit, type Slot } from '@singularity/shared'
import { hairTint } from '../components/people/tints.ts'
import type { Body, Dressed, Layer } from './cast.ts'

const HEIGHTS: Record<Look['height'], number> = { short: 0.95, average: 1, tall: 1.05 }

const SKIN: Record<Look['skin'], string> = { fair: '#cb9c85', tan: '#ae8061', brown: '#8e6349', deep: '#674532' }
const IRIS: Record<Look['iris'], string> = { brown: '#59371e', green: '#598165', blue: '#5981a2' }

/** Turns what someone looks like and wears into what their figure is put together from. */
export function dressed({ look, age, wearing }: { look: Look; age: number; wearing: Outfit }): Dressed {
  const { id } = stageOf(age)
  const skin = SKIN[look.skin]
  const bare: Layer[] = [
    { name: 'skin', colour: skin },
    { name: 'handL', colour: wearing.hands ? COLOURS[wearing.hands.colour].hex : skin },
    { name: 'handR', colour: wearing.hands ? COLOURS[wearing.hands.colour].hex : skin },
    { name: `head-${look.skin}` },
    { name: 'lash' },
    { name: 'eyes' },
    { name: 'iris', colour: IRIS[look.iris] },
  ]
  const colour = hairTint(look, age)
  const tint = (slot: Slot) => COLOURS[wearing[slot]!.colour].hex

  if (id === 'baby') {
    const romper = { name: 'romper', colour: wearing.top ? tint('top') : COLOURS.yellow.hex }

    return { body: 'baby', layers: [...bare, romper, { name: 'hair-fuzz', colour }], size: 1 }
  }

  const worn = (slot: Slot): Layer[] => {
    const kind = wearing[slot]?.kind

    if (!kind) return []

    const named = kind === 'apron' || !['top', 'bottom', 'shoes', 'jacket'].includes(slot)

    return [{ name: named ? kind : `${slot}-${kind}`, colour: tint(slot) }]
  }

  const body: Body = id === 'child' ? 'child' : look.face
  const grown = { child: 0.78 + (age - 3) * 0.03, teen: 0.95, adult: 1, elder: 0.97 }[id]

  return {
    body,
    size: grown * HEIGHTS[look.height],
    umbrella: wearing.umbrella && tint('umbrella'),
    layers: [
      ...bare,
      ...worn('shoes'),
      ...worn('bottom'),
      ...worn('top'),
      ...worn('jacket'),
      ...(wearing.neck?.kind === 'scarf' ? worn('neck') : []),
      ...worn('bag'),
      ...(look.beard && body === 'strong' ? [{ name: 'beard', colour }] : []),
      ...(look.hair === 'none'
        ? []
        : [{ name: `hair-${look.hair}`, colour }]),
      ...worn('hat'),
      ...worn('glasses'),
    ],
  }
}

/** The same person with their eyes closed. */
export function eyesShut(who: Dressed): Dressed {
  const skin = who.layers.find((l) => l.name === 'skin')?.colour

  return {
    ...who,
    layers: who.layers.filter((l) => l.name !== 'iris').map((l) => (l.name === 'eyes' ? { name: 'eyes', colour: skin, plain: true } : l)),
  }
}

/** Someone passing by, who nobody knows. */
export function stranger(random: () => number): Dressed {
  const pick = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)]!
  const hat = random() < 0.2
  const age = random() < 0.15 ? 9 : 20 + random() * 55
  const look: Look = {
    face: pick(LOOKS.face),
    skin: pick(LOOKS.skin),
    eyes: 'round',
    iris: 'brown',
    nose: 'button',
    hair: pick(['curls', 'short', 'crop', 'long', 'bob', 'bun']),
    hairColour: pick(LOOKS.hairColour),
    height: pick(LOOKS.height),
    build: 'average',
    beard: random() < 0.3,
  }
  const colour = () =>
    pick(['white', 'sand', 'red', 'coral', 'yellow', 'green', 'teal', 'blue', 'denim', 'purple', 'pink'] as const)
  const plain = () => pick(['sand', 'grey', 'black', 'brown', 'denim', 'navy'] as const)
  const piece = (slot: Slot, kinds: readonly string[], colour: Colour) => ({
    [slot]: { slot, kind: pick(kinds), colour },
  })
  const wearing: Outfit = {
    ...piece('top', ['tee', 'stripes', 'shirt', 'sweater', 'hoodie'], colour()),
    ...piece('bottom', ['trousers', 'trousers', 'wide', 'shorts', 'skirt', 'long'], plain()),
    ...piece('shoes', ['trainers', 'boots'], plain()),
    ...piece('umbrella', ['umbrella'], colour()),
    ...(random() < 0.35 && piece('jacket', ['bomber', 'blazer', 'coat'], colour())),
    ...(hat && piece('hat', ['cap', 'beanie'], colour())),
    ...(random() < 0.25 && piece('bag', ['bag'], plain())),
  }

  return dressed({ look, age, wearing })
}
