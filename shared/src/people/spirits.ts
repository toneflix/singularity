/** How someone has been feeling over the last few days, which is slower to change than a mood. */
export const SPIRITS = [
  { id: 'low', from: 0, name: 'Feeling low', hint: 'Company and a bit of fun would do them good.' },
  { id: 'steady', from: 42, name: 'Getting by' },
  { id: 'bright', from: 75, name: 'In good spirits' },
] as const

export type SpiritsId = (typeof SPIRITS)[number]['id']
