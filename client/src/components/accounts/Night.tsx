import type { ReactNode } from 'react'
import { SiteLinks } from '../site/links.tsx'

/** The night view of the city that everything before the game sits on. */
export function Night({ children }: { children: ReactNode }) {
  return (
    <main className="gate">
      <img src="/art/saltmere-night.webp" alt="" />
      <div className="gate-box">
        <h1>
          <img src="/logo.svg" alt="" />
          Kin Singularity
        </h1>
        <p className="tagline">The singularity is real, it made you a watcher</p>
        {children}
        <SiteLinks />
      </div>
    </main>
  )
}
