import { useEffect, useState } from 'react'
import { Button } from './bits.tsx'
import { portraits } from '../people/Portrait.tsx'
import { Night } from '../accounts/Night.tsx'

/** How long to wait for fonts and portraits once the city itself is there, and how long the curtain takes to go, in milliseconds. */
const PATIENCE = 8000
const FADE = 600

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Hides the game until everything in it can be seen. `share` goes from 0 to 1 while the city loads. */
export function Curtain({ share, state }: { share: number; state: 'loading' | 'ready' | 'failed' }) {
  const [stage, setStage] = useState<'down' | 'rising' | 'gone'>('down')

  useEffect(() => {
    if (state !== 'ready') return

    let current = true
    const rise = async () => {
      await Promise.race([Promise.all([document.fonts.ready, portraits()]), wait(PATIENCE)])
      if (current) setStage('rising')

      await wait(FADE)
      if (current) setStage('gone')
    }

    void rise()

    return () => {
      current = false
    }
  }, [state])

  if (stage === 'gone') return null

  return (
    <div className={`curtain ${stage}`}>
      <Night>
        <div className="card">
          {state === 'failed' ? (
            <>
              <p>Saltmere didn’t load. Check your connection and try again.</p>
              <Button main onClick={() => location.reload()}>
                Try again
              </Button>
            </>
          ) : (
            <>
              <p>On the way to Saltmere…</p>
              <div
                className="bar"
                role="progressbar"
                aria-label="Loading the city"
                aria-valuenow={Math.round(share * 100)}
              >
                <s style={{ width: `${share * 100}%` }} />
              </div>
            </>
          )}
        </div>
      </Night>
    </div>
  )
}
