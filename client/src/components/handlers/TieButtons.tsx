import { FELLOW_WORDS, type FromClient, type HandlerView, type TieAct } from '@singularity/shared'
import { Button } from '../ui/bits.tsx'

/** What this handler can do about another one right now. */
export function TieButtons({ handler: { name, tie }, send }: { handler: Pick<HandlerView, 'name' | 'tie'>; send: (m: FromClient) => void }) {
  const act = (act: TieAct) => send({ t: 'tie', name, act })

  if (tie === 'asking')
    return (
      <span className="tie">
        <Button aria-label={`Say no to ${name}`} onClick={() => act('decline')}>
          No
        </Button>
        <Button main aria-label={`Say yes to ${name}`} onClick={() => act('accept')}>
          Yes
        </Button>
      </span>
    )
  if (tie === 'asked') return <Button onClick={() => act('takeBack')}>Take it back</Button>
  if (tie === 'none')
    return (
      <Button main onClick={() => act('ask')}>
        Send a {FELLOW_WORDS.request}
      </Button>
    )

  return null
}
