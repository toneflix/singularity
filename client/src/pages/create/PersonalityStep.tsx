import { PRESETS, fromMarkdown, sketch, toMarkdown, type PresetId } from '@singularity/shared'
import { useState } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import { Icon, type IconName } from '../../components/ui/icons.tsx'
import type { StepProps } from './Creator.tsx'
import { Panel } from '../../components/ui/Options.tsx'
import { WORDS } from '../../lib/words.ts'

const ICONS: Record<PresetId, IconName> = {
  builder: 'work',
  caretaker: 'love',
  hustler: 'bolt',
  dreamer: 'moon2',
  skeptic: 'eye',
  peacemaker: 'safe',
  rebel: 'warn',
  loner: 'home',
}

const SECTIONS = [
  ['core', 'Core'],
  ['traits', 'Traits'],
  ['beliefs', 'Beliefs'],
  ['goals', 'Goals'],
] as const

export function PersonalityStep({ life, set }: StepProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const words = WORDS[life.pronoun]
  const preset = PRESETS[life.preset]
  const file = fromMarkdown(life.markdown)
  const problem = draft === null ? null : fromMarkdown(draft)
  const write = (id: PresetId) => set({ preset: id, markdown: toMarkdown('', { sections: sketch(id, life.age) }) })

  return (
    <>
      <h2 className="ask">What’s {life.name} like?</h2>
      <p className="ask-more">You can change it any time, and life will change it too.</p>
      <div className="presets" role="group" aria-label="Ready-made personalities">
        {(Object.keys(PRESETS) as PresetId[]).map((id) => (
          <button key={id} type="button" aria-pressed={id === life.preset} onClick={() => (setDraft(null), write(id))}>
            <Icon name={ICONS[id]} size={28} />
            <strong>{PRESETS[id].name}</strong>
            <span>{PRESETS[id].about}</span>
          </button>
        ))}
      </div>
      <Panel title="PERSONALITY.MD">
        <p className="drive">
          <span>
            <b>Wants to</b> {preset.drive[0]!.toLowerCase() + preset.drive.slice(1)}
          </span>
          <span>
            <b>Weak spot</b> {preset.weakness}
          </span>
        </p>
        {draft === null ? (
          <>
            {!('error' in file) &&
              SECTIONS.map(([id, name]) => (
                <div key={id} className="section">
                  <b className="chip">{name}</b>
                  <ul>
                    {file[id].map((l) => (
                      <li key={l.text}>{l.text}</li>
                    ))}
                  </ul>
                </div>
              ))}
            <div className="two">
              <Button icon="undo" onClick={() => write(life.preset)}>
                Shuffle
              </Button>
              <Button icon="edit" onClick={() => setDraft(life.markdown.replace(/^#.*\n/, `# ${life.name}\n`))}>
                Rewrite it
              </Button>
            </div>
            {life.age < 3 && (
              <p className="dim centre">This is who {words.they}’ll grow into.</p>
            )}
          </>
        ) : (
          <>
            <p className="dim">
              Write it the way {words.they}’d say it. Core lines never change on their own. Add (locked) to the
              end of any other line to keep it too.
            </p>
            <label className="sr" htmlFor="new-personality">
              PERSONALITY.MD
            </label>
            <textarea
              id="new-personality"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck
              rows={18}
              autoFocus
            />
            {problem && 'error' in problem && <p className="problem">{problem.error}</p>}
            <div className="two">
              <Button onClick={() => setDraft(null)}>Never mind</Button>
              <Button
                main
                icon="check"
                disabled={!!problem && 'error' in problem}
                onClick={() => (set({ markdown: draft }), setDraft(null))}
              >
                Keep it
              </Button>
            </div>
          </>
        )}
      </Panel>
    </>
  )
}
