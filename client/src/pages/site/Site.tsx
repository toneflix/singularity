import { useEffect } from 'react'
import { About } from './About.tsx'
import { OPERATOR } from '../../lib/site/operator.ts'
import { SITE, SITE_PAGES, type SitePage } from '../../lib/site/pages.ts'
import { Privacy } from './Privacy.tsx'
import { Refunds } from './Refunds.tsx'
import './site.css'
import { Terms } from './Terms.tsx'

const UPDATED = '1 January 2027'

const BODIES = { about: About, terms: Terms, privacy: Privacy, refunds: Refunds } satisfies Record<SitePage, unknown>

/** The pages people can read before they have an account. */
export default function Site({ page }: { page: SitePage }) {
  const Body = BODIES[page]
  const { title } = SITE[page]

  useEffect(() => {
    document.title = `${title} | Kin Singularity`
  }, [title])

  return (
    <main className="site">
      <div className="site-box">
        <header>
          <a className="site-name" href="/">
            <img src="/logo.svg" alt="" />
            Kin Singularity
          </a>
          <nav aria-label="Pages">
            {SITE_PAGES.map((p) => (
              <a key={p} href={SITE[p].path} aria-current={p === page ? 'page' : undefined}>
                {SITE[p].title}
              </a>
            ))}
          </nav>
        </header>
        <article className="card">
          <h1>{title}</h1>
          {page !== 'about' && <p className="dim">Last updated {UPDATED}</p>}
          <Body />
        </article>
        <footer>
          {OPERATOR.name && (
            <p>
              Kin Singularity is run by {OPERATOR.name}
              {OPERATOR.address && `, ${OPERATOR.address}`}.
            </p>
          )}
          {OPERATOR.email && (
            <p>
              Write to us at <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>.
            </p>
          )}
        </footer>
      </div>
    </main>
  )
}
