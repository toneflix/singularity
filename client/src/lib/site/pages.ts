/** The pages anyone can read without signing in. */
export const SITE = {
  about: { path: '/about', title: 'About and plans' },
  terms: { path: '/terms', title: 'Terms of Service' },
  privacy: { path: '/privacy', title: 'Privacy Policy' },
  refunds: { path: '/refunds', title: 'Refund Policy' },
} as const

export type SitePage = keyof typeof SITE

export const SITE_PAGES = Object.keys(SITE) as SitePage[]

/** The public page at an address, or null when it's part of the game. */
export const sitePage = (path: string) =>
  SITE_PAGES.find((page) => SITE[page].path === (path.replace(/\/+$/, '') || '/')) ?? null
