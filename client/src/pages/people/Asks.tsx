import type { AskView, FromClient } from '@singularity/shared'
import { Button, Face, Sheet } from '../../components/ui/bits.tsx'
import { Portrait } from '../../components/people/Portrait.tsx'

type Send = (m: FromClient) => void

/** Questions from other handlers, and the ones this handler has asked. */
export function AsksPage({
  asks,
  send,
  onOpen,
  onClose,
}: {
  asks: AskView[]
  send: Send
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const incoming = asks.filter((a) => a.incoming)
  const yours = asks.filter((a) => !a.incoming).reverse()

  return (
    <Sheet title="Questions" onClose={onClose}>
      {asks.length > 0 ? (
        <p className="dim">A question waits for a week.</p>
      ) : (
        <p className="card dim">
          Nothing to answer right now. To ask about someone else’s character, open their page.
        </p>
      )}
      {incoming.length > 0 && <h3 className="head">For you to answer</h3>}
      {incoming.map((a) => (
        <Incoming key={a.id} ask={a} send={send} onOpen={onOpen} />
      ))}
      {yours.length > 0 && <h3 className="head">What you’ve asked</h3>}
      {yours.map((a) => (
        <Outgoing key={a.id} ask={a} send={send} onOpen={onOpen} />
      ))}
    </Sheet>
  )
}

function Pair({ ask, onOpen }: { ask: AskView; onOpen: (id: string) => void }) {
  const { who, with: other, newcomer } = ask

  return (
    <span className="duo">
      {who.id ? (
        <button type="button" className="plain" aria-label={`Open ${who.name}`} onClick={() => onOpen(who.id!)}>
          <Face id={who.id} name={who.name} />
        </button>
      ) : (
        newcomer && (
          <i className="face unborn">
            <Portrait look={newcomer.look} age={who.age} wearing={newcomer.outfit} />
          </i>
        )
      )}
      <button type="button" className="plain" aria-label={`Open ${other.name}`} onClick={() => onOpen(other.id)}>
        <Face id={other.id} name={other.name} />
      </button>
    </span>
  )
}

function Incoming({ ask, send, onOpen }: { ask: AskView; send: Send; onOpen: (id: string) => void }) {
  const { id, who, with: other, word, newcomer } = ask
  const reply = (yes: boolean) => send({ t: 'answer', id, yes })

  return (
    <div className="card ask-card">
      <div className="row">
        <Pair ask={ask} onOpen={onOpen} />
        <h3>
          Can {who.name} be {other.name}’s {word}?
        </h3>
      </div>
      <p className="dim">
        {newcomer
          ? `${who.name} is ${who.age || 'a newborn'}. ${other.name} would look after them.`
          : word === 'friend' || word === 'partner'
            ? 'Whether it lasts is up to them.'
            : 'They’ll find out from an old letter.'}
      </p>
      <div className="two">
        <Button onClick={() => reply(false)}>No</Button>
        <Button main onClick={() => reply(true)}>
          Yes
        </Button>
      </div>
    </div>
  )
}

function outcome({ state, problem }: AskView) {
  if (problem) return `${state === 'yes' ? 'They said yes, but it couldn’t happen. ' : ''}${problem}`
  if (state === 'waiting') return 'Waiting for an answer.'
  if (state === 'late') return 'Nobody answered in time.'
  if (state === 'no') return 'They said no. You can ask again in a week.'

  return 'They said yes.'
}

function Outgoing({ ask, send, onOpen }: { ask: AskView; send: Send; onOpen: (id: string) => void }) {
  const { id, who, with: other, word, state, newcomer } = ask

  return (
    <div className="card ask-card">
      <div className="row">
        <Pair ask={ask} onOpen={onOpen} />
        <div>
          <strong>
            {who.name} as {other.name}’s {word}
          </strong>
          <p className="dim">{outcome(ask)}</p>
        </div>
      </div>
      <div className={newcomer && state !== 'waiting' ? 'two' : 'one'}>
        <Button onClick={() => send({ t: 'dismiss', id })}>{state === 'waiting' ? 'Take it back' : 'Clear this'}</Button>
        {newcomer && state !== 'waiting' && (
          <Button main onClick={() => send({ t: 'draft', id })}>
            Change {who.name}
          </Button>
        )}
      </div>
    </div>
  )
}
