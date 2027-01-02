import { KINSHIPS, agesFit, type AskView, type FromClient, type Kinship, type PersonDetail, type PersonGlance } from '@singularity/shared'
import { useState } from 'react'
import { Button, Face } from '../ui/bits.tsx'
import { Options } from '../ui/Options.tsx'

/** Asks another handler whether one of yours can be family or friends with theirs. */
export function AskForm({
  p,
  mine,
  asks,
  send,
  onAsks,
}: {
  p: PersonDetail
  mine: PersonGlance[]
  asks: AskView[]
  send: (m: FromClient) => void
  onAsks: () => void
}) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState(mine[0]?.id ?? '')
  const [as, setAs] = useState<Kinship>('friend')

  const you = mine.find((m) => m.id === picked) ?? mine[0]

  if (!you) return null

  const between = asks.find(
    (a) => a.state === 'waiting' && [a.who.id, a.with.id].includes(you.id) && [a.who.id, a.with.id].includes(p.id),
  )
  const kinds = (Object.entries(KINSHIPS) as [Kinship, string][]).filter(([k]) => agesFit(k, you.age, p.age))
  const kind = kinds.some(([k]) => k === as) ? as : kinds[0]![0]

  if (!open)
    return (
      <Button icon="ppl" className="wide" onClick={() => setOpen(true)}>
        Ask if they can be family or friends
      </Button>
    )

  return (
    <div className="card ask-card">
      <h3>Ask about {p.name}</h3>
      {mine.length > 1 && (
        <div className="faces" role="group" aria-label="Which of your characters?">
          {mine.map((m) => (
            <button key={m.id} type="button" aria-pressed={m === you} onClick={() => setPicked(m.id)}>
              <Face id={m.id} name={m.name} size={58} />
              <b>{m.name}</b>
            </button>
          ))}
        </div>
      )}
      {between ? (
        <>
          <p>
            {between.incoming
              ? `${p.name}’s handler has already asked you about ${you.name}.`
              : `You’ve already asked about ${you.name} and ${p.name}.`}
          </p>
          <Button main className="wide" onClick={onAsks}>
            See your questions
          </Button>
        </>
      ) : (
        <>
          <Options label={`${you.name} would be ${p.name}’s`} value={kind} options={kinds} onPick={setAs} />
          <p className="dim">Romance isn’t on the list. That’s up to the two of them.</p>
          <Button main className="wide" onClick={() => send({ t: 'ask', mine: you.id, theirs: p.id, as: kind })}>
            Ask their handler
          </Button>
        </>
      )}
    </div>
  )
}
