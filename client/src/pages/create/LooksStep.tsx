import { LOOKS, abilities, buildsFor, stageOf, type Look } from '@singularity/shared'
import { useState } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import { Figure, Portrait } from '../../components/people/Portrait.tsx'
import type { StepProps } from './Creator.tsx'
import { Clothes } from '../../components/people/Clothes.tsx'
import { Options, Panel, Swatches } from '../../components/ui/Options.tsx'
import { WORDS, capital, pick } from '../../lib/words.ts'

const named = <T extends string>(list: readonly T[]) => list.map((x) => [x, capital(x)] as const)

const FACES = [
  ['soft', 'Soft'],
  ['strong', 'Strong'],
] as const

const HAIR = named(LOOKS.hair).map(([id, name]) => [id, id === 'none' ? 'Shaved' : name] as const)

const SKIN = [
  ['fair', 'Fair skin', '#e3b199'],
  ['tan', 'Tan skin', '#c48f6c'],
  ['brown', 'Brown skin', '#966044'],
  ['deep', 'Deep brown skin', '#5f3c2c'],
] as const

const IRIS = [
  ['brown', 'Brown eyes', '#5a3a24'],
  ['green', 'Green eyes', '#4f7f5a'],
  ['blue', 'Blue eyes', '#4a7fa0'],
] as const

const HAIR_COLOUR = [
  ['black', 'Black hair', '#2a1c18'],
  ['brown', 'Brown hair', '#6b3f26'],
  ['auburn', 'Auburn hair', '#a44f28'],
  ['blonde', 'Blonde hair', '#d0a052'],
  ['grey', 'Grey hair', '#cfcac2'],
] as const

const BEARD = [
  ['no', 'No beard'],
  ['yes', 'Beard'],
] as const

type Side = 'face' | 'body' | 'clothes'

const SIDES = named(['face', 'body', 'clothes'] as const)

export function LooksStep({ life, set }: StepProps) {
  const [side, setSide] = useState<Side>('face')
  const { look, age, outfit } = life
  const words = WORDS[life.pronoun]
  const stage = stageOf(age).id
  const grown = age >= 18
  const change = (some: Partial<Look>) => set({ look: { ...look, ...some } })

  const surprise = () =>
    change({
      skin: pick(LOOKS.skin),
      eyes: pick(LOOKS.eyes),
      iris: pick(LOOKS.iris),
      nose: pick(LOOKS.nose),
      hair: pick(LOOKS.hair),
      hairColour: pick(LOOKS.hairColour.slice(0, 4)),
    })

  return (
    <div className={`looks ${side}`}>
      <div className="stage">
        {side !== 'face' && grown ? (
          <Figure look={look} age={age} wearing={outfit} />
        ) : (
          <Portrait look={look} age={age} wearing={outfit} />
        )}
        {side === 'body' && <Body life={life} they={words.they} />}
      </div>
      <Panel>
        <div className="tabs" role="tablist">
          {SIDES.filter(([id]) => id !== 'clothes' || stage !== 'baby').map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={side === id} onClick={() => setSide(id)}>
              {name}
            </button>
          ))}
        </div>
        {side === 'clothes' && (
          <>
            <Clothes outfit={outfit} whole={grown} change={(outfit) => set({ outfit })} />
            <p className="dim centre">
              After this, {words.they} choose{words.s} what to wear.
            </p>
          </>
        )}
        {side === 'face' && (
          <>
            {grown && <Options label="Face" value={look.face} options={FACES} onPick={(face) => change({ face })} />}
            <Swatches label="Skin" value={look.skin} options={SKIN} onPick={(skin) => change({ skin })} />
            <Swatches label="Eye colour" value={look.iris} options={IRIS} onPick={(iris) => change({ iris })} />
            {stage !== 'elder' && (
              <Swatches
                label="Hair colour"
                value={look.hairColour}
                options={HAIR_COLOUR}
                onPick={(hairColour) => change({ hairColour })}
              />
            )}
            {stage !== 'baby' && (
              <>
                <Options label="Hair" value={look.hair} options={HAIR} onPick={(hair) => change({ hair })} />
                <Options
                  label="Eyes"
                  value={look.eyes}
                  options={named(LOOKS.eyes)}
                  onPick={(eyes) => change({ eyes })}
                />
                <Options
                  label="Nose"
                  value={look.nose}
                  options={named(LOOKS.nose)}
                  onPick={(nose) => change({ nose })}
                />
              </>
            )}
            {grown && look.face === 'strong' && (
              <Options
                label="Beard"
                value={look.beard ? 'yes' : 'no'}
                options={BEARD}
                onPick={(beard) => change({ beard: beard === 'yes' })}
              />
            )}
            <Button icon="brush" className="wide" onClick={surprise}>
              Surprise me
            </Button>
          </>
        )}
        {side === 'body' && (
          <>
            <Options
              label="Height"
              value={look.height}
              options={named(LOOKS.height)}
              onPick={(height) => change({ height })}
            />
            <Options
              label="Build"
              value={look.build}
              options={named(buildsFor(age))}
              onPick={(build) => change({ build })}
            />
            <p className="dim centre">
              {grown
                ? `Build also decides how quickly ${words.they} get${words.s} hungry.`
                : `${capital(words.they)}’ll grow into this.`}
            </p>
          </>
        )}
      </Panel>
    </div>
  )
}

function Body({ life, they }: Pick<StepProps, 'life'> & { they: string }) {
  const can = abilities(life.look, life.age)
  const bars = [
    ['Strength', can.strength],
    ['Stamina', can.stamina],
    ['Speed', can.speed],
  ] as const

  return (
    <div className="abilities">
      <span>{capital(they)} can lift</span>
      <h2>{can.lift} kg</h2>
      <span>{can.load}</span>
      {bars.map(([name, value]) => (
        <div key={name}>
          <b>{name}</b>
          <div className="bar" role="img" aria-label={`${name}: ${value} out of 100`}>
            <s style={{ width: `${value}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}
