import { DAY, GAME_MINUTES_PER_REAL_MINUTE, type Pronoun } from '@singularity/shared'

export const WORDS: Record<Pronoun, { they: string; them: string; their: string; s: string; themself: string }> = {
  she: { they: 'she', them: 'her', their: 'her', s: 's', themself: 'herself' },
  he: { they: 'he', them: 'him', their: 'his', s: 's', themself: 'himself' },
  they: { they: 'they', them: 'them', their: 'their', s: '', themself: 'themselves' },
}

export const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1)

/** How long some game minutes take in the real world, in words. */
export function realTime(gameMinutes: number, speed: number) {
  const minutes = Math.max(0, gameMinutes / (GAME_MINUTES_PER_REAL_MINUTE * speed))
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

  if (minutes < 1) return 'Less than a minute'
  if (minutes < 90) return say(Math.round(minutes), 'minute')

  return minutes < 24 * 60 ? say(Math.round(minutes / 60), 'hour') : say(Math.round(minutes / DAY), 'day')
}

export const FIRST_NAMES: Record<Pronoun, string[]> = {
  she: ['Zuri', 'Mira', 'Odile', 'Wren', 'Leila', 'Nova', 'Ingrid', 'Paz', 'Thea', 'Yemi'],
  he: ['Dario', 'Kwame', 'Felix', 'Anders', 'Rafi', 'Hugo', 'Tariq', 'Milo', 'Jun', 'Caspian'],
  they: ['Ash', 'Remy', 'Quinn', 'Sage', 'Indigo', 'Marlow', 'Kit', 'River', 'Ellis', 'Juno'],
}

export const SURNAMES = ['Bell', 'Okafor', 'Navarro', 'Thorne', 'Castell', 'Ito', 'Mercer', 'Adeyemi', 'Rook', 'Sorrel']

export const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!
