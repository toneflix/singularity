import { LOOKS, PLAIN_LOOK, outfit, type Look, type Outfit } from '@singularity/shared'
import type { City, Person } from '../game/world.ts'

/** How Saltmere's first residents look, and what they have on when the story starts. */
export const FIRST_LOOKS: Record<string, { look: Partial<Look>; outfit: Outfit }> = {
  ada: {
    look: {},
    outfit: outfit({ top: 'tee white', jacket: 'bomber green', bottom: 'trousers brown', shoes: 'trainers sand' }),
  },
  sami: { look: {}, outfit: outfit({ top: 'stripes blue', bottom: 'shorts navy', shoes: 'trainers red' }) },
  tomas: {
    look: {
      face: 'strong',
      skin: 'fair',
      iris: 'green',
      nose: 'broad',
      hair: 'short',
      hairColour: 'auburn',
      beard: true,
    },
    outfit: outfit({ top: 'sweater coral', bottom: 'trousers navy', shoes: 'boots brown' }),
  },
  edda: {
    look: { skin: 'fair', iris: 'blue', hair: 'bun', hairColour: 'grey', height: 'short' },
    outfit: outfit({ top: 'sweater purple', bottom: 'long black', shoes: 'loafers brown', neck: 'scarf yellow' }),
  },
  mei: {
    look: { skin: 'tan', hair: 'bob' },
    outfit: outfit({ top: 'stripes yellow', bottom: 'skirt navy', shoes: 'trainers white' }),
  },
  raj: {
    look: { face: 'strong', hair: 'short', height: 'tall' },
    outfit: outfit({ top: 'tee white', jacket: 'blazer navy', bottom: 'trousers navy', shoes: 'loafers black' }),
  },
  iris: {
    look: { skin: 'fair', iris: 'green', hair: 'long', hairColour: 'auburn', build: 'slim' },
    outfit: outfit({ top: 'sweater teal', bottom: 'trousers navy', shoes: 'trainers white', bag: 'bag brown' }),
  },
  kofi: {
    look: { face: 'strong', skin: 'deep', hair: 'crop', hairColour: 'grey' },
    outfit: outfit({ top: 'sweater white', bottom: 'trousers brown', shoes: 'loafers brown' }),
  },
  nia: {
    look: { eyes: 'almond', hair: 'long', hairColour: 'brown' },
    outfit: outfit({ top: 'sweater coral', bottom: 'wide denim', shoes: 'trainers white' }),
  },
  joss: {
    look: { face: 'strong', skin: 'deep', hair: 'crop', build: 'athletic' },
    outfit: outfit({
      top: 'tee white',
      jacket: 'bomber coral',
      bottom: 'trousers black',
      shoes: 'boots black',
      hat: 'cap yellow',
    }),
  },
  lena: {
    look: { skin: 'tan', iris: 'green', hair: 'bun' },
    outfit: outfit({ top: 'sweater green', bottom: 'trousers green', shoes: 'trainers white' }),
  },
  pell: {
    look: { face: 'strong', skin: 'fair', iris: 'green', hair: 'crop', hairColour: 'brown' },
    outfit: outfit({ top: 'shirt navy', bottom: 'trousers black', shoes: 'boots black', hat: 'cap navy' }),
  },
  bram: {
    look: { face: 'strong', skin: 'deep', hair: 'none', beard: true, build: 'broad' },
    outfit: outfit({ top: 'sweater white', jacket: 'apron green', bottom: 'trousers brown', shoes: 'boots brown' }),
  },
  vera: {
    look: { skin: 'fair', iris: 'blue', hair: 'bob', hairColour: 'brown' },
    outfit: outfit({ top: 'tee blue', jacket: 'blazer brown', bottom: 'trousers brown', shoes: 'loafers brown' }),
  },
  ivo: {
    look: { face: 'strong', skin: 'deep', hair: 'crop' },
    outfit: outfit({ top: 'sweater denim', bottom: 'trousers navy', shoes: 'boots brown' }),
  },
  sol: {
    look: { skin: 'tan', hair: 'bob' },
    outfit: outfit({ top: 'sweater yellow', bottom: 'skirt black', shoes: 'loafers black' }),
  },
  otis: {
    look: { face: 'strong', skin: 'fair', iris: 'green', hair: 'short', hairColour: 'brown', beard: true },
    outfit: outfit({ top: 'sweater yellow', bottom: 'trousers brown', shoes: 'boots brown' }),
  },
}

/** A look for someone nobody designed. */
export function anyLook(city: City, p: Person): Look {
  const face = p.pronoun === 'she' ? 'soft' : p.pronoun === 'he' ? 'strong' : city.pick(LOOKS.face)

  return {
    ...PLAIN_LOOK,
    face,
    skin: city.pick(LOOKS.skin),
    eyes: city.pick(LOOKS.eyes),
    iris: city.pick(LOOKS.iris),
    nose: city.pick(LOOKS.nose),
    hair: city.pick(
      face === 'soft' ? (['curls', 'long', 'bob', 'bun'] as const) : (['short', 'crop', 'none'] as const),
    ),
    hairColour: city.pick(['black', 'brown', 'auburn', 'blonde'] as const),
    beard: face === 'strong' && city.random() < 0.4,
  }
}
