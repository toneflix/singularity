import type { Look } from '@singularity/shared'

const HAIR: Record<Look['hairColour'], string> = {
  black: '#3a2a22',
  brown: '#7d4c32',
  auburn: '#c0633a',
  blonde: '#f0c070',
  grey: '#f4f1ec',
}

export const hairTint = (look: Look, age: number) => HAIR[age >= 65 ? 'grey' : look.hairColour]
