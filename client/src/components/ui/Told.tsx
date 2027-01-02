import { ContentFilter, START_CONTENT, type ContentSettings } from '@singularity/shared'
import { createContext, useContext, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { Looks, Wonder } from './bits.tsx'

/** Decides how much of everything gets through to this handler. */
export const Seen = createContext(new ContentFilter(START_CONTENT))

const ignore = () => {}

/** Tells everything inside what people look like, and what this handler wants to see. */
export function Shown({
  looks,
  content,
  wonder = ignore,
  children,
}: {
  looks: ComponentProps<typeof Looks>['value']
  content: ContentSettings
  /** Asks who someone is when they haven’t been seen yet. */
  wonder?: (id: string) => void
  children: ReactNode
}) {
  const filter = useMemo(() => new ContentFilter(content), [content])

  return (
    <Looks value={looks}>
      <Wonder value={wonder}>
        <Seen value={filter}>{children}</Seen>
      </Wonder>
    </Looks>
  )
}

/** Something that happened or was said, the way this handler has asked to see it. */
export function Told({ text, still = false }: { text: string; /** Can’t be tapped. */ still?: boolean }) {
  return useContext(Seen)
    .read(text)
    .map(({ as, text }, i) =>
      as === 'plain' ? (
        text
      ) : as === 'hidden' ? (
        <em key={i} className="unseen">
          {text}
        </em>
      ) : (
        <Warned key={`${i} ${text}`} text={text} still={still} />
      ),
    )
}

function Warned({ text, still }: { text: string; still: boolean }) {
  const [open, setOpen] = useState(false)

  if (open) return text
  if (still) return <em className="unseen">(self-harm or abuse)</em>

  return (
    <button type="button" className="warned" onClick={() => setOpen(true)}>
      Self-harm or abuse. Tap to read
    </button>
  )
}
