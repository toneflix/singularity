import { Suspense, lazy, useEffect } from 'react'
import { Gate } from './pages/accounts/Gate.tsx'
import { Host } from './components/handlers/HandlerFace.tsx'
import { usePath } from './lib/route.ts'
import { sitePage } from './lib/site/pages.ts'
import { useSettings } from './lib/settings.ts'
import { wear } from './lib/themes.ts'
import { Play } from './pages/Play.tsx'

const Site = lazy(() => import('./pages/site/Site.tsx'))

export function App() {
  const [settings, change] = useSettings()
  const site = sitePage(usePath())

  useEffect(() => wear(settings.theme), [settings.theme])

  if (site)
    return (
      <Suspense fallback={null}>
        <Site page={site} />
      </Suspense>
    )

  return settings.token ? (
    <Host value={settings.server}>
      <Play key={`${settings.server} ${settings.token}`} settings={settings} change={change} />
    </Host>
  ) : (
    <Gate settings={settings} change={change} />
  )
}
