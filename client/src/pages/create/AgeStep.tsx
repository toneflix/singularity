import {
  BABY_DAYS,
  CLUES,
  DAY,
  GUARDIANS,
  PLAIN_LOOK,
  PLAIN_OUTFIT,
  STAGES,
  STORY_MAX,
  TRUST_MAX,
  outfit,
  stageOf,
  type Clue,
  type GuardianKind,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button, Face, number } from '../../components/ui/bits.tsx'
import { Pager, SearchBox, useFinder } from '../../components/ui/finder.tsx'
import { Icon } from '../../components/ui/icons.tsx'
import { Portrait } from '../../components/people/Portrait.tsx'
import { AskFirst, asksFirst, canRaise, stageName, type StepProps } from './Creator.tsx'
import { Options, Panel } from '../../components/ui/Options.tsx'
import { realTime } from '../../lib/words.ts'

const KINDS = Object.entries(GUARDIANS).map(([id, { name }]) => [id as GuardianKind, name] as const)
const PICTURES = {
  baby: { ...PLAIN_LOOK, skin: 'tan' },
  child: { ...PLAIN_LOOK, skin: 'brown' },
  teen: { ...PLAIN_LOOK, skin: 'tan', hair: 'bob' },
  adult: PLAIN_LOOK,
  elder: { ...PLAIN_LOOK, skin: 'deep', face: 'strong', hair: 'crop' },
} as const

const CLOTHES_BY_AGE = {
  baby: {},
  child: outfit({ top: 'stripes blue' }),
  teen: outfit({ top: 'hoodie purple' }),
  adult: PLAIN_OUTFIT,
  elder: outfit({ top: 'shirt white', jacket: 'blazer navy' }),
}

export function AgeStep({ life, set, city, ...rest }: StepProps) {
  const stage = stageOf(life.age)
  const young = life.age < 18

  return (
    <>
      <h2 className="ask">How old are they?</h2>
      <div className="ages">
        {STAGES.map((s) => (
          <button key={s.id} type="button" aria-pressed={s === stage} onClick={() => set({ age: s.start })}>
            <Portrait look={PICTURES[s.id]} age={s.start} wearing={CLOTHES_BY_AGE[s.id]} />
            <b>{s.name}</b>
            <span>{s.id === 'elder' ? '65 and over' : `${s.from} to ${s.to}`}</span>
          </button>
        ))}
      </div>
      <Panel>
        <label className="slider">
          <strong>{life.age === 0 ? 'Newborn' : `${life.age} ${life.age === 1 ? 'year' : 'years'} old`}</strong>
          <input
            type="range"
            aria-label="Age"
            min={stage.from}
            max={stage.to}
            value={life.age}
            onChange={(e) => set({ age: Number(e.target.value) })}
          />
        </label>
        <p className="dim">
          A year here takes {city.speed ? realTime(12 * DAY, city.speed).toLowerCase() : 'forever while time is paused'}
          .
        </p>
      </Panel>
      {young && <Carer life={life} set={set} city={city} {...rest} />}
      {life.age < 3 && <TrustFund life={life} set={set} city={city} {...rest} />}
    </>
  )
}

function Carer({ life, set, known, listing, send, city }: StepProps) {
  const { guardian, age } = life
  const [as, setAs] = useState<GuardianKind>(guardian?.as ?? 'parent')
  const [cared, setCared] = useState(!!guardian)
  const finder = useFinder({ listing, latest: 0, send, group: 'everyone', fits: { as, age } })
  const able = (finder.shown?.people ?? []).map(({ person }) => person)
  const carer = known.get(guardian?.id ?? '')
  const fits = !!carer && canRaise(life, carer, as)

  // Starts with whoever comes first, or keeps the same person when they fit.
  useEffect(() => {
    if (!cared || (fits && guardian?.as === as)) return

    const id = fits ? carer.id : able[0]?.id

    if (id) set({ guardian: { id, as } })
  }, [cared, as, fits, finder.shown])

  return (
    <Panel title={`Who’s looking after this ${stageName(age)}?`}>
      <div className="two">
        <Button
          main={cared}
          aria-pressed={cared}
          onClick={() => setCared(true)}
        >
          Someone
        </Button>
        <Button main={!cared} aria-pressed={!cared} onClick={() => (setCared(false), set({ guardian: null }))}>
          Nobody
        </Button>
      </div>
      {cared ? (
        <>
          <Options label="Who are they?" value={as} options={KINDS} onPick={setAs} />
          <div ref={finder.top}>
            <SearchBox finder={finder} />
          </div>
          {finder.shown && !able.length && <p className="dim">Nobody in Saltmere fits that right now.</p>}
          <div className="faces" role="group" aria-label="Pick someone">
            {able.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === guardian?.id}
                onClick={() => set({ guardian: { id: p.id, as } })}
              >
                <Face id={p.id} name={p.name} size={58} />
                <b>{p.name}</b>
                <span>
                  {p.age}
                  {asksFirst(p) && ', ask first'}
                </span>
              </button>
            ))}
          </div>
          <Pager finder={finder} />
          {carer && asksFirst(carer) && (
            <AskFirst>
              Your {stageName(age)} will arrive once {carer.name}’s handler says yes.
              {life.trust && ' Your handsels stay with you until then.'}
            </AskFirst>
          )}
        </>
      ) : (
        <Warning age={age} speed={city.speed} />
      )}
    </Panel>
  )
}

/** What a start with nobody means, said plainly before anyone chooses it. */
function Warning({ age, speed }: { age: number; speed: number }) {
  const [title, text] =
    age < 3
      ? [
          speed ? `${realTime(BABY_DAYS * DAY, speed)} to be found.` : 'Three of their days to be found.',
          `That’s ${BABY_DAYS} days in their world. If nobody helps, the baby won’t make it.`,
        ]
      : age < 13
        ? [
            'This is a very hard start.',
            'They’ll sleep rough and have to beg, steal or ask for help. Hunger and cold can kill them if nobody steps in.',
          ]
        : [
            'This is a hard start.',
            'They can work after school and pay for a shared room, but there’s nobody to catch them if it goes wrong.',
          ]

  return (
    <div className="warning">
      <Icon name="warn" size={30} />
      <p>
        <strong>{title}</strong>
        {text}
      </p>
    </div>
  )
}

function TrustFund({ life, set, city }: StepProps) {
  const { trust } = life
  const most = Math.min(TRUST_MAX, city.handlerCash)

  if (!trust)
    return (
      <Panel>
        <Button
          icon="gift"
          className="wide"
          disabled={!most}
          onClick={() => set({ trust: { amount: Math.min(1000, most), clue: 'locket', story: '' } })}
        >
          Hide a trust fund
        </Button>
        <p className="dim centre">Leave a clue and hope the right person finds it.</p>
      </Panel>
    )

  return (
    <Panel title="A hidden trust fund">
      <p className="dim">
        Whoever takes the baby in might find out one day. Most of it stays locked until the baby turns 18. If the baby
        dies, it goes to the city.
      </p>
      <label className="slider">
        <strong>{number(trust.amount)} handsels</strong>
        <input
          type="range"
          aria-label="How much to hide"
          min={100}
          max={Math.max(100, most)}
          step={100}
          value={trust.amount}
          onChange={(e) => set({ trust: { ...trust, amount: Number(e.target.value) } })}
        />
      </label>
      <Options
        label="The clue"
        value={trust.clue}
        options={Object.entries(CLUES) as [Clue, string][]}
        onPick={(clue) => set({ trust: { ...trust, clue } })}
      />
      <label htmlFor="trust-story">What’s the family’s secret?</label>
      <textarea
        id="trust-story"
        className="plain-text"
        rows={3}
        maxLength={STORY_MAX}
        value={trust.story}
        onChange={(e) => set({ trust: { ...trust, story: e.target.value } })}
        placeholder="Her grandmother owned half the harbour, and never forgave them for running."
      />
      <Button className="wide" onClick={() => set({ trust: null })}>
        Forget the trust fund
      </Button>
    </Panel>
  )
}
