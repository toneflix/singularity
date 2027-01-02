/** Everything a role can allow. Roles are collections of these. */
export const PERMISSIONS = {
  'overview.view': { name: 'See the overview', about: 'How many people play, who’s paying and how the world is doing.' },
  'handlers.view': { name: 'See handlers', about: 'Look up handlers, their email addresses and their plans.' },
  'handlers.manage': { name: 'Manage handlers', about: 'Give handlers a role, suspend them and let them back in.' },
  'subscriptions.manage': { name: 'Give plans', about: 'Put a handler on a plan without them paying for it.' },
  'plans.manage': { name: 'Manage plans', about: 'Create plans, set prices and discounts, and choose what each one includes.' },
  'payments.view': { name: 'See payments', about: 'See who paid, how much and when.' },
  'roles.manage': { name: 'Manage roles', about: 'Create roles and choose what each one allows.' },
} as const

export type Permission = keyof typeof PERMISSIONS
export const PERMISSION_NAMES = Object.keys(PERMISSIONS) as Permission[]

/** The role everyone starts with. It allows nothing in the admin area. */
export const HANDLER_ROLE = 'handler'
/** The role that allows everything, including permissions added later. */
export const ADMIN_ROLE = 'admin'

export const ROLE_NAME_MAX = 40
export const ROLE_ABOUT_MAX = 160
export const ROLES_MAX = 50

export interface RoleDraft {
  name: string
  about: string
  permissions: Permission[]
}

export interface Role extends RoleDraft {
  slug: string
  /** Built-in roles can't be changed or deleted. */
  builtIn: boolean
}

/** What a role allows. */
export const allowedBy = (role: Role | null): Permission[] =>
  !role ? [] : role.slug === ADMIN_ROLE ? PERMISSION_NAMES : PERMISSION_NAMES.filter((p) => role.permissions.includes(p))
