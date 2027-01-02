import { Sheet } from '../../components/ui/bits.tsx'
import { THEMES, type ThemeName } from '../../lib/themes.ts'

export function ThemesPage({ now, pick, onClose }: { now: ThemeName; pick: (t: ThemeName) => void; onClose: () => void }) {
  return (
    <Sheet title="Theme" onClose={onClose}>
      <div className="themes">
        {(Object.keys(THEMES) as ThemeName[]).map((t) => {
          const { name, about, colours: c } = THEMES[t]

          return (
            <button
              key={t}
              type="button"
              aria-pressed={t === now}
              onClick={() => pick(t)}
              style={{ background: c.panel, color: c.ink, borderColor: c.line }}
            >
              <span style={{ background: `linear-gradient(${c.s1},${c.s2})` }}>
                <i style={{ background: c.pri, borderColor: c.line }} />
                <i style={{ background: c.acc, borderColor: c.line }} />
              </span>
              <strong>{name}</strong>
              <em style={{ color: c.mut }}>{t === now ? 'On now' : about}</em>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
