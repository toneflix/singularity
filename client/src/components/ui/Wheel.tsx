import { useState } from 'react'
import { Icon, type IconName } from './icons.tsx'
import type { Settings } from '../../lib/settings.ts'

export type Slice = 'story' | 'people' | 'mind' | 'whisper' | 'money' | 'city' | 'create' | 'settings'

const SLICES: { id: Slice; icon: IconName; label: string; about: (name: string) => string }[] = [
  { id: 'story', icon: 'book', label: 'Story', about: () => 'What’s been going on' },
  { id: 'people', icon: 'ppl', label: 'People', about: () => 'Everyone in Saltmere' },
  { id: 'mind', icon: 'bolt', label: 'Mind', about: (n) => `Who ${n} is, and why` },
  { id: 'whisper', icon: 'talk', label: 'Whisper', about: (n) => `Give ${n} a feeling` },
  { id: 'money', icon: 'gift', label: 'Send', about: (n) => `Help ${n} out a little` },
  { id: 'city', icon: 'city', label: 'City', about: () => 'Weather, money and AI' },
  { id: 'create', icon: 'plus', label: 'New life', about: () => 'Bring someone new into the world' },
  { id: 'settings', icon: 'cog', label: 'Settings', about: () => 'Your account, theme and world' },
]

const at = (r: number, deg: number) =>
  `${(183 + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(183 + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`

const TOGGLES: { key: 'hints' | 'bubbles' | 'overlay' | 'controls'; label: string; icon: IconName }[] = [
  { key: 'hints', label: 'Hints', icon: 'hint' },
  { key: 'bubbles', label: 'Bubbles', icon: 'bubble' },
  { key: 'overlay', label: 'Overlay', icon: 'gauge' },
  { key: 'controls', label: 'Controls', icon: 'ways' },
]

export function Wheel({
  star,
  settings,
  change,
  onPick,
  onClose,
}: {
  star: string
  settings: Settings
  change: (s: Partial<Settings>) => void
  onPick: (s: Slice) => void
  onClose: () => void
}) {
  const [over, setOver] = useState<number | null>(null)
  const shown = over === null ? null : SLICES[over]!

  return (
    <div
      className="wheel-layer"
      role="dialog"
      aria-label="Menu"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="wheel">
        <svg width="366" height="366" viewBox="0 0 366 366" aria-hidden="true">
          {SLICES.map((s, i) => {
            const c = i * 45 - 90

            return (
              <path
                key={s.id}
                className={over === i ? 'on' : ''}
                onPointerEnter={() => setOver(i)}
                onClick={() => onPick(s.id)}
                d={`M${at(76, c - 18.5)}L${at(180, c - 21.2)}A180 180 0 0 1 ${at(180, c + 21.2)}L${at(76, c + 18.5)}A76 76 0 0 0 ${at(76, c - 18.5)}Z`}
              />
            )
          })}
        </svg>
        {SLICES.map((s, i) => {
          const c = ((i * 45 - 90) * Math.PI) / 180

          return (
            <button
              key={s.id}
              type="button"
              className={over === i ? 'on' : ''}
              autoFocus={i === 0}
              style={{ left: 183 + 130 * Math.cos(c), top: 183 + 130 * Math.sin(c) }}
              onPointerEnter={() => setOver(i)}
              onFocus={(e) => e.target.matches(':focus-visible') && setOver(i)}
              onClick={() => onPick(s.id)}
            >
              <Icon name={s.icon} size={27} />
              <b>{s.label}</b>
            </button>
          )
        })}
        <div className="hub">
          <strong>{shown ? shown.label : star || 'Menu'}</strong>
          <span>{shown ? shown.about(star || 'someone') : 'Pick a slice'}</span>
        </div>
      </div>
      <div className="toggles">
        {TOGGLES.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={settings[t.key]}
            onClick={() => change({ [t.key]: !settings[t.key] })}
          >
            <Icon name={t.icon} />
            <b>{t.label}</b>
            <i className="switch">
              <u />
            </i>
          </button>
        ))}
      </div>
      <button type="button" className="menu close" aria-label="Close the menu" onClick={onClose}>
        <Icon name="plus" size={34} />
      </button>
    </div>
  )
}
