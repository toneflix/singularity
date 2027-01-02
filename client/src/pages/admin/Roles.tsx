import {
  PERMISSIONS,
  PERMISSION_NAMES,
  ROLE_ABOUT_MAX,
  ROLE_NAME_MAX,
  type Permission,
  type RoleDraft,
  type RoleRow,
} from '@singularity/shared'
import { useEffect, useState } from 'react'
import { Button, number } from '../../components/ui/bits.tsx'
import type { AdminPages } from '../../lib/world.ts'
import { Field, Loading, Split, Sure, Toggle, useSaved, type SectionProps } from './parts.tsx'

const NEW = 'new'
const BLANK: RoleDraft = { name: '', about: '', permissions: [] }

export const howMany = (n: number) => `${number(n)} ${n === 1 ? 'handler' : 'handlers'}`

export function RolesSection({
  ask,
  rest: [chosen],
  open,
  live,
  pages,
  mine,
}: SectionProps & { pages: AdminPages; mine: Permission[] }) {
  const roles = pages.roles?.roles

  useEffect(() => {
    if (live) ask({ do: 'roles' })
  }, [ask, live])
  useSaved(pages.roles, open)

  if (!roles) return <Loading />

  const role = chosen === NEW ? null : (roles.find((r) => r.slug === chosen) ?? roles[0]!)

  return (
    <Split
      chosen={!!chosen}
      back="All roles"
      onBack={() => open()}
      list={
        <>
          <ul className="panel rows">
            {roles.map((r) => (
              <li key={r.slug}>
                <button type="button" aria-current={r === role} onClick={() => open(r.slug)}>
                  <span>
                    <strong>{r.name}</strong>
                    <span className="dim">{howMany(r.handlers)}</span>
                  </span>
                  {r.builtIn && <em className="chip">Built in</em>}
                </button>
              </li>
            ))}
          </ul>
          <Button main icon="plus" className="wide" onClick={() => open(NEW)}>
            New role
          </Button>
        </>
      }
    >
      <RoleForm
        key={role ? JSON.stringify({ ...role, handlers: 0 }) : NEW}
        role={role}
        mine={mine}
        onSave={(draft) => ask({ do: 'saveRole', slug: role?.slug ?? null, draft })}
        onRemove={(slug) => (ask({ do: 'removeRole', slug }), open())}
      />
    </Split>
  )
}

function RoleForm({
  role,
  mine,
  onSave,
  onRemove,
}: {
  role: RoleRow | null
  mine: Permission[]
  onSave: (draft: RoleDraft) => void
  onRemove: (slug: string) => void
}) {
  const [draft, setDraft] = useState<RoleDraft>(role ?? BLANK)
  const set = (some: Partial<RoleDraft>) => setDraft((d) => ({ ...d, ...some }))
  const over = !!role && role.permissions.some((p) => !mine.includes(p))
  const fixed = !!role?.builtIn || over
  const { name, about, permissions } = draft

  return (
    <form className="panel" onSubmit={(e) => (e.preventDefault(), onSave({ name, about, permissions }))}>
      <h2>{role?.name ?? 'New role'}</h2>
      {fixed ? (
        <p className="dim">
          {role?.about} {over ? 'It allows more than your role does, so you can’t change it.' : 'It’s built in, so it can’t be changed.'}
        </p>
      ) : (
        <>
          <Field label="Name">
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={ROLE_NAME_MAX}
                value={name}
                onChange={(e) => set({ name: e.target.value })}
              />
            )}
          </Field>
          <Field label="What it’s for">
            {(ids) => (
              <input
                {...ids}
                maxLength={ROLE_ABOUT_MAX}
                value={about}
                onChange={(e) => set({ about: e.target.value })}
              />
            )}
          </Field>
        </>
      )}
      <h3>What they can do</h3>
      <div className="toggles-list">
        {PERMISSION_NAMES.map((p) => (
          <Toggle
            key={p}
            {...PERMISSIONS[p]}
            on={permissions.includes(p)}
            disabled={fixed || !mine.includes(p)}
            onChange={(on) => set({ permissions: on ? [...permissions, p] : permissions.filter((x) => x !== p) })}
          />
        ))}
      </div>
      {!fixed && (
        <div className="choices">
          <Button main type="submit" disabled={!name.trim()}>
            {role ? 'Save changes' : 'Create role'}
          </Button>
          {role &&
            (role.handlers ? (
              <p className="dim">To delete this role, give the {howMany(role.handlers)} who have it another one first.</p>
            ) : (
              <Sure question={`Delete ${role.name}?`} yes="Delete it" onYes={() => onRemove(role.slug)}>
                Delete
              </Sure>
            ))}
        </div>
      )}
    </form>
  )
}
