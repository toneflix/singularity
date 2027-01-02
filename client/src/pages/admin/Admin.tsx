import { ADMIN_NEEDS, type AdminAsk, type FromClient, type Permission } from '@singularity/shared'
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { Button } from '../../components/ui/bits.tsx'
import { Icon, type IconName } from '../../components/ui/icons.tsx'
import { ADMIN_PATH, goTo } from '../../lib/route.ts'
import type { AdminPages, Note, World } from '../../lib/world.ts'
import './admin.css'
import { Handlers } from './Handlers.tsx'
import { OverviewSection } from './Overview.tsx'
import type { SectionProps } from './parts.tsx'
import { Payments } from './Payments.tsx'
import { PlansSection } from './Plans.tsx'
import { RolesSection } from './Roles.tsx'

interface Section {
  id: keyof AdminPages
  name: string
  icon: IconName
  Body: (p: SectionProps & { pages: AdminPages; mine: Permission[] }) => ReactNode
}

const SECTIONS: Section[] = [
  { id: 'overview', name: 'Overview', icon: 'gauge', Body: OverviewSection },
  { id: 'handlers', name: 'Handlers', icon: 'ppl', Body: Handlers },
  { id: 'plans', name: 'Plans', icon: 'star', Body: PlansSection },
  { id: 'payments', name: 'Payments', icon: 'wallet', Body: Payments },
  { id: 'roles', name: 'Roles', icon: 'key', Body: RolesSection },
]

const leave = () => goTo('/')

/** The admin area. People only see the sections their role lets them use. */
export default function Admin({
  parts: [wanted, ...rest],
  world,
  note,
  send,
}: {
  parts: string[]
  world: World
  note: Note | null
  send: (m: FromClient) => void
}) {
  const mine = world.account?.permissions ?? []
  const sections = SECTIONS.filter((s) => ADMIN_NEEDS[s.id as AdminAsk['do']].some((p) => mine.includes(p)))
  const section = wanted ? sections.find((s) => s.id === wanted) : sections[0]
  const id = section?.id
  const ask = useCallback((a: AdminAsk) => send({ t: 'admin', ask: a }), [send])
  const open = useCallback(
    (...to: string[]) => goTo([ADMIN_PATH, id, ...to.map(encodeURIComponent)].join('/')),
    [id],
  )
  const page = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLDivElement>(null)
  const here = [id, ...rest].join('/')

  useEffect(() => void page.current?.scrollTo(0, 0), [here])
  useEffect(() => {
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [id])

  return (
    <main className="admin">
      <nav aria-label="Admin">
        <div className="admin-name">
          <strong>{world.name}</strong>
          <span>Admin</span>
        </div>
        <div className="admin-sections" ref={nav}>
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={s === section ? 'page' : undefined}
              onClick={() => goTo(`${ADMIN_PATH}/${s.id}`)}
            >
              <Icon name={s.icon} size={20} />
              {s.name}
            </button>
          ))}
        </div>
        <Button icon="back" className="admin-leave" onClick={leave}>
          Back to the city
        </Button>
      </nav>
      <div className="admin-page" ref={page}>
        {section ? (
          <>
            <h1>{section.name}</h1>
            <section.Body
              key={section.id}
              ask={ask}
              rest={rest}
              open={open}
              live={world.state === 'live'}
              pages={world.admin}
              mine={mine}
            />
          </>
        ) : (
          <div className="panel">
            <h2>{mine.length ? 'There’s nothing for you here' : 'This part is for admins'}</h2>
            <p>If you think you should be able to open it, ask an admin to change your role.</p>
            <Button main onClick={leave}>
              Back to the city
            </Button>
          </div>
        )}
      </div>
      <div className="note-place" role="status">
        {note && (
          <p key={note.id} className={`note ${note.bad ? 'bad' : ''}`}>
            {note.text}
          </p>
        )}
      </div>
      {world.state === 'lost' && <p className="lost">We’ve lost the server for a moment. Reconnecting…</p>}
    </main>
  )
}
