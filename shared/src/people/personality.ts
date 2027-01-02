export const SECTIONS = ['core', 'traits', 'beliefs', 'goals'] as const
export type Section = (typeof SECTIONS)[number]
export const MAX_LINE = 160
export const MAX_LINES = 8

export interface Line {
  id: number
  text: string
  locked: boolean
}
export interface Change {
  id: number
  at: number
  by: 'character' | 'handler'
  section: Section
  before: string | null
  after: string | null
  because: string
  undone: boolean
}
export interface Personality {
  sections: Record<Section, Line[]>
  changes: Change[]
}

const TITLES: Record<Section, string> = { core: 'Core', traits: 'Traits', beliefs: 'Beliefs', goals: 'Goals' }
const LOCK = /\s*\(locked\)\s*$/i

/** The part of PERSONALITY.MD a handler can edit. Core lines are always theirs alone. */
export function toMarkdown(name: string, p: { sections: Draft }): string {
  const parts = SECTIONS.map(
    (s) =>
      `## ${TITLES[s]}\n\n${p.sections[s].map((l) => `- ${l.text}${l.locked && s !== 'core' ? ' (locked)' : ''}`).join('\n')}`,
  )

  return `# ${name}\n\n${parts.join('\n\n')}\n`
}

export type Draft = Record<Section, { text: string; locked: boolean }[]>

/** Reads an edited file back. Returns an error a person can act on instead of guessing. */
export function fromMarkdown(md: string): Draft | { error: string } {
  const out: Draft = { core: [], traits: [], beliefs: [], goals: [] }
  let section: Section | null = null

  for (const raw of md.toWellFormed().split(/\r?\n/)) {
    const line = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()

    if (!line || /^#(\s|$)/.test(line)) continue

    const heading = /^##+\s*(.+)$/.exec(line)

    if (heading) {
      const found = SECTIONS.find((s) => TITLES[s].toLowerCase() === heading[1]!.trim().toLowerCase())

      if (!found) return { error: `“${heading[1]}” isn’t a section. Use Core, Traits, Beliefs or Goals.` }
      section = found
      continue
    }

    if (!section) return { error: 'Put every line under Core, Traits, Beliefs or Goals.' }

    const body = line.replace(/^[-*]\s+/, '')
    const text = body.replace(LOCK, '').trim()

    if (!text) continue
    if (text.length > MAX_LINE)
      return { error: `This line is too long. Keep it under ${MAX_LINE} characters: “${text.slice(0, 40)}…”` }
    out[section].push({ text, locked: section === 'core' || LOCK.test(body) })
    if (out[section].length > MAX_LINES) return { error: `${TITLES[section]} can have up to ${MAX_LINES} lines.` }
  }

  if (!out.core.length) return { error: 'Leave at least one line under Core. It’s who they are.' }

  return out
}
