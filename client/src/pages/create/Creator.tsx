import {
  PLAIN_LOOK,
  PLAIN_OUTFIT,
  STAGES,
  agesFit,
  buildsFor,
  couldPair,
  sketch,
  stageOf,
  toMarkdown,
  type CityGlance,
  type FromClient,
  type GuardianKind,
  type NewLife,
  type PeoplePage as Listing,
  type PersonGlance,
} from '@singularity/shared'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import { Icon } from '../../components/ui/icons.tsx'
import { AgeStep } from './AgeStep.tsx'
import { LooksStep } from './LooksStep.tsx'
import { NameStep } from './NameStep.tsx'
import { PeopleStep } from './PeopleStep.tsx'
import { PersonalityStep } from './PersonalityStep.tsx'
import { StartStep } from './StartStep.tsx'
import { FIRST_NAMES, SURNAMES, WORDS, capital, pick } from '../../lib/words.ts'

export interface StepProps {
  life: NewLife
  set: (some: Partial<NewLife>) => void
  /** Everyone the handler has come across, by id. */
  known: ReadonlyMap<string, PersonGlance>
  listing: Listing | null
  send: (m: FromClient) => void
  city: CityGlance
}

function blank(): NewLife {
  const age = 27

  return {
    name: pick(FIRST_NAMES.she),
    surname: pick(SURNAMES),
    pronoun: 'she',
    age,
    tribe: null,
    look: PLAIN_LOOK,
    outfit: PLAIN_OUTFIT,
    guardian: null,
    ties: [],
    preset: 'dreamer',
    markdown: toMarkdown('', { sections: sketch('dreamer', age) }),
    home: 'mill_street',
    skills: [],
    bank: 500,
    cash: 50,
    trust: null,
  }
}

/** Whether another handler has to agree before someone can be tied to them. */
export const asksFirst = (p: PersonGlance | undefined) => p?.kind === 'character' && !p.yours && !p.free

const canPartner = (life: NewLife, p: PersonGlance) => p.single && couldPair(life.age, p.age)

export const canRaise = (life: NewLife, p: PersonGlance, as: GuardianKind) => agesFit(as, p.age, life.age)

/** Drops whatever no longer fits after a new age. */
function fit(life: NewLife, before: NewLife, known: StepProps['known']): NewLife {
  if (life.age === before.age) return life

  const { age } = life
  const adult = age >= 18
  const carer = life.guardian && known.get(life.guardian.id)

  return {
    ...life,
    guardian: carer && !adult && canRaise(life, carer, life.guardian!.as) ? life.guardian : null,
    ties: life.ties.filter((t) => {
      const p = known.get(t.id)

      return p && (t.as !== 'partner' || canPartner(life, p)) && (t.as !== 'friend' || age >= 3)
    }),
    look: buildsFor(age).includes(life.look.build) ? life.look : { ...life.look, build: 'average' },
    markdown: adult === before.age >= 18 ? life.markdown : toMarkdown('', { sections: sketch(life.preset, age) }),
    skills: age >= 13 ? life.skills : [],
    bank: adult ? life.bank || (before.age >= 18 ? 0 : 500) : 0,
    cash: adult ? life.cash || (before.age >= 18 ? 0 : 50) : 0,
    trust: age < 3 ? life.trust : null,
  }
}

const STEPS = [
  { title: () => 'New life', next: () => 'their family and friends', Body: AgeStep },
  { title: () => 'Family and friends', next: () => 'a name', Body: PeopleStep },
  { title: () => 'Name and tribe', next: (w: Words) => `${w.their} looks`, Body: NameStep },
  {
    title: (w: Words) => `${capital(w.their)} looks`,
    next: (w: Words) => `who ${w.they} ${w.s ? 'is' : 'are'}`,
    Body: LooksStep,
  },
  {
    title: (w: Words) => `Who ${w.they} ${w.s ? 'is' : 'are'}`,
    next: (w: Words) => `how ${w.they} start${w.s}`,
    Body: PersonalityStep,
  },
  { title: (w: Words) => `How ${w.they} start${w.s}`, next: () => '', Body: StartStep },
]

type Words = (typeof WORDS)['she']

/** Says what happens when another handler has to agree. */
export const AskFirst = ({ children }: { children: ReactNode }) => (
  <p className="ask-first">
    <Icon name="ppl" />
    <span>{children}</span>
  </p>
)

/** Six steps from nobody to somebody. */
export function Creator({
  known,
  listing,
  city,
  send,
  problem,
  start,
  onPlans,
  onClose,
}: {
  known: StepProps['known']
  listing: Listing | null
  city: CityGlance
  send: (m: FromClient) => void
  /** Changes whenever the world says no to something. */
  problem: number | null
  /** Someone made earlier, to change. */
  start: NewLife | null
  onPlans: () => void
  onClose: () => void
}) {
  const [life, setLife] = useState(() => start ?? blank())
  const [step, setStep] = useState(0)
  const [sent, setSent] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const full = !city.room
    ? 'Saltmere is full for now. There’ll be room again when someone’s life ends.'
    : !city.slots
      ? 'You’re already watching over as many people as your plan allows.'
      : ''
  const words = WORDS[life.pronoun]
  const { title, next, Body } = STEPS[step]!
  const last = step === STEPS.length - 1
  const waits = asksFirst(known.get(life.guardian?.id ?? ''))
  const named = life.name.trim() && life.surname.trim()

  useEffect(() => setSent(false), [problem])
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
  }, [step])

  const set = (some: Partial<NewLife>) => setLife((old) => fit({ ...old, ...some }, old, known))

  const go = () => {
    if (!last) return setStep(step + 1)

    setSent(true)
    send({ t: 'create', life: { ...life, name: life.name.trim(), surname: life.surname.trim() } })
  }

  return (
    <section className="creator" aria-label="New life" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header>
        <button
          type="button"
          className="round"
          aria-label={step ? 'Go back a step' : 'Back to the city'}
          onClick={() => (step ? setStep(step - 1) : onClose())}
        >
          <Icon name="back" />
        </button>
        <h1>{title(words)}</h1>
        <div className="dots" role="img" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((_, i) => (
            <i key={i} className={i <= step ? 'on' : ''} />
          ))}
        </div>
      </header>
      <div className="steps" ref={scroll}>
        {!full ? (
          <Body key={step} life={life} set={set} known={known} listing={listing} send={send} city={city} />
        ) : (
          <div className="panel">
            <p>{full}</p>
            {city.room > 0 && (
              <Button main icon="star" className="wide" onClick={onPlans}>
                See the plans
              </Button>
            )}
          </div>
        )}
      </div>
      <footer>
        <Button main className="wide big" onClick={go} disabled={sent || !!full || (step >= 2 && !named)}>
          {last ? (sent ? 'One moment…' : waits ? `Ask if ${life.name.trim()} can come` : `Bring ${life.name.trim()} to life`) : `Next: ${next(words)}`}
        </Button>
      </footer>
    </section>
  )
}

export const stageName = (age: number) => stageOf(age).name.toLowerCase()

export { STAGES }
