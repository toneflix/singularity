import { HOMES, PLACES, SKILLS, SKILLS_MAX, START_MONEY_MAX, type PlaceId, type Skill } from '@singularity/shared'
import { number } from '../../components/ui/bits.tsx'
import { Portrait } from '../../components/people/Portrait.tsx'
import type { StepProps } from './Creator.tsx'
import { Options, Panel } from '../../components/ui/Options.tsx'
import { WORDS, capital } from '../../lib/words.ts'

const AREAS = (Object.entries(PLACES) as [PlaceId, (typeof PLACES)[PlaceId]][])
  .filter(([, place]) => place.home)
  .map(([id, place]) => [id, capital(place.name.replace(/^the /, ''))] as const)

export function StartStep({ life, set, city, ...rest }: StepProps) {
  const words = WORDS[life.pronoun]
  const adult = life.age >= 18
  const guardian = rest.known.get(life.guardian?.id ?? '')
  const pickSkill = (skill: Skill) =>
    set({
      skills: life.skills.includes(skill)
        ? life.skills.filter((s) => s !== skill)
        : [...life.skills, skill].slice(-SKILLS_MAX),
    })

  const story = guardian
    ? `${life.name} will live with ${guardian.name}.`
    : life.age < 3
      ? `${life.name} will be left on a doorstep somewhere in Saltmere, with a note. You can’t tip anyone off.`
      : life.age < 13
        ? `${life.name} will step off the train with nowhere to go.`
        : adult
          ? `${life.name} will step off the morning train with one bag and no memory of anywhere else.`
          : `${life.name} will step off the train and rent a bed in a shared room.`

  return (
    <>
      <div className="meet">
        <Portrait look={life.look} age={life.age} wearing={life.outfit} />
        <h2>
          {life.name} {life.surname}
        </h2>
        <p>{story}</p>
      </div>
      {!guardian && life.age >= 13 && (
        <Panel>
          <Options
            label={`Where ${words.they} live${words.s}`}
            value={life.home}
            options={AREAS}
            onPick={(home) => set({ home })}
          />
          <p className="dim">They’ll rent a place there if one’s free.</p>
        </Panel>
      )}
      {life.age >= 13 && (
        <Panel title={`What ${words.they}’${words.s ? 's' : 're'} good at`}>
          <p className="dim">Pick up to two.</p>
          <div className="skills" role="group" aria-label="Skills">
            {(Object.entries(SKILLS) as [Skill, (typeof SKILLS)[Skill]][]).map(([id, { name, about }]) => (
              <button key={id} type="button" aria-pressed={life.skills.includes(id)} onClick={() => pickSkill(id)}>
                <strong>{name}</strong>
                <span>{about}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      {adult && <Money life={life} set={set} city={city} {...rest} />}
    </>
  )
}

function Money({ life, set, city }: StepProps) {
  const most = Math.min(START_MONEY_MAX, city.handlerCash)
  const pots = [
    ['bank', 'In the bank', 'Safe, and used for rent and bills'],
    ['cash', 'In their pocket', 'Quick to spend, and easy to lose'],
  ] as const

  return (
    <Panel title="A head start">
      <p className="dim">
        It comes out of your {number(city.handlerCash)} handsels. Rent is around {HOMES.flat.rent} a week.
        {life.age >= 65 && ' Elders don’t get hired.'}
      </p>
      {pots.map(([pot, name, about]) => {
        const other = pot === 'bank' ? life.cash : life.bank

        return (
          <label key={pot} className="slider">
            <strong>
              {name}: {number(life[pot])}
            </strong>
            <input
              type="range"
              aria-label={name}
              min={0}
              max={pot === 'bank' ? most : Math.min(1000, most)}
              step={50}
              value={life[pot]}
              onChange={(e) => set({ [pot]: Math.max(0, Math.min(Number(e.target.value), most - other)) })}
            />
            <span className="dim">{about}</span>
          </label>
        )
      })}
    </Panel>
  )
}
