import {
  PERMISSION_NAMES,
  ROLES_MAX,
  ROLE_ABOUT_MAX,
  ROLE_NAME_MAX,
  allowedBy,
  type Permission,
  type Role,
  type RoleDraft,
} from '@singularity/shared'
import { tidy } from '../../services/ai/mind.ts'
import type { RoleStore } from './rolestore.ts'
import { Sorry } from '../../sorry.ts'

/** Turns a name into lowercase words joined by dashes. */
export const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, ROLE_NAME_MAX)
    .replace(/^-+|-+$/g, '')

/** What each role allows, and who decides. Nobody can hand out a permission they don't have. */
export class Roles {
  private readonly store: RoleStore

  constructor(store: RoleStore) {
    this.store = store
  }

  list() {
    return this.store.roles()
  }

  /** What a handler with this role may do. */
  async allowed(slug: string): Promise<Permission[]> {
    return allowedBy(await this.store.role(slug))
  }

  /** Whether someone with these permissions could hand out this role, or manage whoever has it. */
  within(mine: Permission[], role: Role) {
    return allowedBy(role).every((p) => mine.includes(p))
  }

  /** The roles someone with these permissions may give. */
  async giveable(mine: Permission[]) {
    return (await this.list()).filter((r) => this.within(mine, r))
  }

  /** Creates a role, or changes the one with this slug. Returns its slug. */
  async save(mine: Permission[], slug: unknown, draft: unknown): Promise<string> {
    const { name, about, permissions } = this.read(draft)

    if (!permissions.every((p) => mine.includes(p))) throw new Sorry('You can only allow what you can do yourself.')

    if (slug === null) {
      const made = { slug: slugOf(name), name, about, permissions, builtIn: false }

      if (!made.slug) throw new Sorry('Use some letters or numbers in the name.')
      if (!(await this.store.add(made)))
        throw new Sorry(
          (await this.store.role(made.slug))
            ? 'There’s already a role with that name.'
            : `There can be up to ${ROLES_MAX} roles.`,
        )

      return made.slug
    }

    const role = await this.changeable(mine, slug)

    await this.store.save({ ...role, name, about, permissions })

    return role.slug
  }

  async remove(mine: Permission[], slug: unknown): Promise<Role> {
    const role = await this.changeable(mine, slug)

    if (!(await this.store.remove(role.slug)))
      throw new Sorry(`Someone still has the ${role.name} role. Give them another one first.`)

    return role
  }

  private async changeable(mine: Permission[], slug: unknown): Promise<Role> {
    const role = typeof slug === 'string' ? await this.store.role(slug) : null

    if (!role) throw new Sorry('That role is gone.')
    if (role.builtIn) throw new Sorry(`${role.name} is built in, so it can’t be changed.`)
    if (!this.within(mine, role)) throw new Sorry(`${role.name} allows more than you can do, so you can’t change it.`)

    return role
  }

  private read(draft: unknown): RoleDraft {
    const { name, about, permissions } = (draft ?? {}) as Partial<Record<keyof RoleDraft, unknown>>
    const wanted = Array.isArray(permissions) ? permissions : []
    const called = tidy(name, ROLE_NAME_MAX)

    if (!called) throw new Sorry('Give the role a name.')

    return {
      name: called,
      about: tidy(about, ROLE_ABOUT_MAX),
      permissions: PERMISSION_NAMES.filter((p) => wanted.includes(p)),
    }
  }
}
