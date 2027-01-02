import type { FromClient } from '@singularity/shared'
import { useState } from 'react'
import { SignInMethods } from '../../components/accounts/SignInMethods.tsx'
import { SiteLinks } from '../../components/site/links.tsx'
import { Button, Sheet } from '../../components/ui/bits.tsx'
import { ADMIN_PATH, goTo } from '../../lib/route.ts'
import type { Settings } from '../../lib/settings.ts'
import { THEMES } from '../../lib/themes.ts'
import type { World } from '../../lib/world.ts'

export function SettingsPage({
  world,
  trouble,
  send,
  settings,
  change,
  onClose,
  onTheme,
  onContent,
  onProfile,
  onPlans,
  onSignOut,
}: {
  world: World
  trouble: string
  send: (m: FromClient) => void
  settings: Settings
  change: (s: Partial<Settings>) => void
  onClose: () => void
  onTheme: () => void
  onContent: () => void
  onProfile: () => void
  onPlans: () => void
  onSignOut: () => void
}) {
  const [server, setServer] = useState(settings.server)

  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="card row">
        <p>
          You’re signed in as <strong>{world.handler}</strong>
        </p>
        <Button icon="key" onClick={onSignOut}>
          Sign out
        </Button>
      </div>
      <Button icon="edit" className="wide" onClick={onProfile}>
        Your profile
      </Button>
      {trouble && <p className="problem">{trouble}</p>}
      <SignInMethods methods={world.methods} server={settings.server} dark={THEMES[settings.theme].dark} send={send} />
      {world.account && (
        <div className="card row">
          <p>
            You’re on the <strong>{world.account.membership.plan.name}</strong> plan
          </p>
          <Button icon="star" onClick={onPlans}>
            Plans
          </Button>
        </div>
      )}
      {!!world.account?.permissions.length && (
        <Button icon="bank" className="wide" onClick={() => (onClose(), goTo(ADMIN_PATH))}>
          Open admin
        </Button>
      )}
      <Button icon="brush" className="wide" onClick={onTheme}>
        Change your theme
      </Button>
      <Button icon="eye" className="wide" onClick={onContent}>
        Choose what you see
      </Button>
      <button
        type="button"
        className="card row sharing"
        aria-pressed={settings.resume}
        onClick={() => change({ resume: !settings.resume })}
      >
        Open the map where you left it
        <i className="switch">
          <u />
        </i>
      </button>
      <form
        className="card"
        onSubmit={(e) => (e.preventDefault(), change({ server: server.trim(), token: '' }), onClose())}
      >
        <h3>Visit another world</h3>
        <p className="dim">You’ll need an account there. Leave this empty to come back home.</p>
        <label className="sr" htmlFor="address">
          World address
        </label>
        <input
          id="address"
          value={server}
          onChange={(e) => setServer(e.target.value)}
          placeholder="play.example.com"
          autoCapitalize="none"
          autoComplete="off"
        />
        <Button main type="submit" className="wide">
          Go there
        </Button>
      </form>
      <p className="dim small">This is an early version of the game.</p>
      <SiteLinks />
    </Sheet>
  )
}
