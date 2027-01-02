import type { ReactNode } from 'react'
import { SITE, SITE_PAGES, type SitePage } from '../../lib/site/pages.ts'

/** Opens a public page in a new tab, so nobody loses their place in the game. */
export const PageLink = ({ to, children }: { to: SitePage; children?: ReactNode }) => (
  <a href={SITE[to].path} target="_blank" rel="noopener">
    {children ?? SITE[to].title}
  </a>
)

/** Links to every public page. */
export const SiteLinks = () => (
  <nav className="site-links" aria-label="About this website">
    {SITE_PAGES.map((page) => (
      <PageLink key={page} to={page} />
    ))}
  </nav>
)
