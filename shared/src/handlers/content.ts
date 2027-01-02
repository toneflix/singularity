import type { Tribe } from '../types.ts'

/** The choices for each kind of content, mildest first. */
export const CONTENT = {
  violence: { name: 'Violence', levels: { off: 'Off screen', shown: 'Shown', graphic: 'Graphic' } },
  swearing: { name: 'Swearing', levels: { bleeped: 'Bleeped', mild: 'Mild', strong: 'Strong' } },
  slurs: { name: 'Slurs between tribes', levels: { hidden: 'Hidden', shown: 'Shown' } },
  harm: { name: 'Self-harm and abuse', levels: { skip: 'Skip it', warn: 'Warn me', shown: 'Shown' } },
} as const

export type ContentTopic = keyof typeof CONTENT

export type ContentSettings = { [T in ContentTopic]: keyof (typeof CONTENT)[T]['levels'] }

/** Mild until a handler turns it up. Self-harm and abuse start behind a tap. */
export const START_CONTENT: ContentSettings = { violence: 'shown', swearing: 'mild', slurs: 'hidden', harm: 'warn' }

export const CONTENT_TOPICS = Object.keys(CONTENT) as ContentTopic[]

/** Returns null unless every topic has a level that exists. */
export function readContent(value: unknown): ContentSettings | null {
  if (!value || typeof value !== 'object') return null

  const given = value as Record<string, unknown>
  const fits = CONTENT_TOPICS.every((t) => typeof given[t] === 'string' && Object.hasOwn(CONTENT[t].levels, given[t]))

  return fits ? (Object.fromEntries(CONTENT_TOPICS.map((t) => [t, given[t]])) as ContentSettings) : null
}

/** What hateful people in Saltmere call each other's tribes. All of them are made up. */
export const TRIBAL_SLURS: Record<Tribe, string> = {
  Tidekin: 'bilger',
  Railborn: 'ashbiter',
  Hillward: 'fogbrain',
  Lanternfolk: 'wickling',
}

const SLUR = new RegExp(`\\b(?:${Object.values(TRIBAL_SLURS).join('|')})s?\\b`, 'gi')

const STRONG =
  /\b(?:(?:mother)?fuck\w*|(?:bull|horse|dip)?shit(?:s|ty|tier|head|heads|ting|e)?|cunts?|bastards?|bitch(?:es|y|ing)?|arseholes?|assholes?|wank(?:ers?|ing)|twats?|pricks?|bollocks)\b/gi

const MILD =
  /\b(?:(?:god)?damn(?:ed|it)?|dammit|bloody|bugger(?:ed|s)?|crap(?:py|s)?|arses?|piss(?:ed|ing)?|sod off|(?<=(?:what the|bloody|go to) )hell)\b/gi

const GRAPHIC =
  /\b(?:(?<!in (?:my|our|your|his|her|their|the) )blood(?! (?:relat|sugar|pressure|test|orange))|blood(?:ied|stain\w*|bath)|bleed(?:s|ing)?|bled|gore|gory|entrails|severed|mangled|maimed|disembowel\w*|gouged?|corpses?|open wounds?|slit (?:his|her|their|my|your) throat|bones? (?:snapp|crack|stick)\w*)\b/i

const VIOLENT =
  /\b(?:punch(?:es|ed|ing)?|stab(?:s|bed|bing)?|strangl\w+|murder(?:s|ed|er|ers|ing)?|kill(?:s|ed|er|ing)?|shot (?:at|him|her|them|me|dead)|black eye|attack(?:s|ed|ing)?|(?:beat|beats|beating|beaten) (?:\S+ )?up|throws? a (?:fist|punch)|(?:hit|hits|kicked|kicks|slapped|slaps|headbutted) (?:me|him|her|them|you)|(?:was|were) drowning|nearly drowned|(?:break|broke|breaks|smash|smashed) (?:your|his|her|their|my) (?:nose|jaw|face|teeth|legs?|arms?))\b/i

const HARM =
  /\b(?:suicid\w+|self-harm\w*|overdos\w+|(?:kill|hurt|cut|harm)(?:s|ed|ing|ting)? (?:myself|himself|herself|themselves|themself|yourself)|(?:end|ending|take|took|taking) (?:my|his|her|their|your) own life|end my life|(?:want|wants|wanted) to die|better off without me|abus(?:e|es|ed|ive|er|ers|ing)|molest\w*|rap(?:e|ed|ist)|(?:hits|beats) (?:his|her|their) (?:wife|husband|partner|kids?|children|child|son|daughter)|the baby i walked past died|in the cold, before anyone stopped)\b/i

/** Part of a text, and how someone should see it. */
export interface Passage {
  as: 'plain' | 'hidden' | 'warned'
  text: string
}

const NOTES = {
  off: '(violence hidden)',
  shown: '(gory details hidden)',
  skip: '(self-harm or abuse hidden)',
  slur: '(slur)',
}

const bleep = (word: string) => word.replace(/\S+/g, (w) => w[0] + '*'.repeat(w.length - 1))

/** Shows a text the way one handler has asked to see it. */
export class ContentFilter {
  private readonly settings: ContentSettings

  constructor(settings: ContentSettings) {
    this.settings = settings
  }

  read(text: string): Passage[] {
    const out: Passage[] = []

    for (const sentence of text.split(/(?<=[.!?…][”’")]*\s)/))
      for (const part of this.sentence(sentence)) {
        const last = out.at(-1)

        if (!part.text) continue
        if (last?.as !== part.as) out.push(part)
        else if (part.as !== 'hidden') last.text += part.text
        else if (last.text.trimEnd() !== part.text.trimEnd()) out.push(part)
      }

    return out
  }

  private sentence(text: string): Passage[] {
    const { violence, harm } = this.settings
    const harmful = HARM.exec(text)

    if (harmful) {
      if (harm === 'skip') return this.replace(text, harmful, { as: 'hidden', text: NOTES.skip })
      if (harm === 'warn') return this.replace(text, harmful, null)

      return this.words(text)
    }

    const graphic = violence === 'graphic' ? null : GRAPHIC.exec(text)
    const violent = violence === 'off' ? (graphic ?? VIOLENT.exec(text)) : graphic

    if (violent && violence !== 'graphic') return this.replace(text, violent, { as: 'hidden', text: NOTES[violence] })

    return this.words(text)
  }

  /** Swaps a sentence for a note, or puts it behind a tap, and leaves who said it and the quote marks alone. */
  private replace(text: string, found: RegExpExecArray, note: Passage | null): Passage[] {
    const from = text.slice(0, found.index).search(/[“"][^“"]*$/) + 1
    const to = /[”"]\s*$/.exec(text)?.index ?? text.length
    const space = /\s*$/.exec(text.slice(0, to))![0]

    return [
      ...this.words(text.slice(0, from)),
      note
        ? { ...note, text: note.text + space }
        : {
            as: 'warned',
            text: this.words(text.slice(from, to))
              .map((p) => p.text)
              .join(''),
          },
      { as: 'plain', text: text.slice(to) },
    ]
  }

  private words(text: string): Passage[] {
    const { swearing, slurs } = this.settings
    let clean = text

    if (swearing !== 'strong') clean = clean.replace(STRONG, bleep)
    if (swearing === 'bleeped') clean = clean.replace(MILD, bleep)
    if (slurs === 'hidden') clean = clean.replace(SLUR, NOTES.slur)

    return [{ as: 'plain', text: clean }]
  }
}
