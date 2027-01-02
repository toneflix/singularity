import { BIO_MAX, type FromClient, type HandlerProfile } from '@singularity/shared'
import { useEffect, useRef, useState } from 'react'
import { Button, Sheet, number } from '../../components/ui/bits.tsx'
import { Pager } from '../../components/ui/finder.tsx'
import { HandlerFace } from '../../components/handlers/HandlerFace.tsx'
import { shrink } from '../../lib/picture.ts'
import { Told } from '../../components/ui/Told.tsx'
import { PersonRow } from '../../components/people/PersonRow.tsx'
import { TieButtons } from '../../components/handlers/TieButtons.tsx'

type Send = (m: FromClient) => void

/** What everyone can see about a handler. Their own has a way to change it. */
export function ProfilePage({
  name,
  profile,
  changes,
  latest,
  send,
  onOpen,
  onFellow,
  onLeaders,
  onBack,
}: {
  name: string
  profile: HandlerProfile | null
  /** Goes up when something has changed between this handler and another. */
  changes: number
  /** The newest event, so the page is asked for again when something happens. */
  latest: number
  send: Send
  onOpen: (id: string) => void
  onFellow: (name: string) => void
  onLeaders: () => void
  onBack: () => void
}) {
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState(false)
  const shown = profile?.name === name ? profile : null

  useEffect(() => send({ t: 'profile', name, page }), [send, name, page, changes, latest])

  if (!shown)
    return (
      <Sheet title={name} onClose={onBack}>
        <p className="dim">One moment…</p>
      </Sheet>
    )

  return (
    <Sheet title={name} onClose={onBack}>
      <div className="profile">
        <HandlerFace name={name} picture={shown.picture} size={96} />
        {shown.bio && (
          <p>
            <Told text={shown.bio} />
          </p>
        )}
      </div>
      {shown.yours &&
        (editing ? (
          <Editor profile={shown} send={send} onDone={() => setEditing(false)} />
        ) : (
          <Button main icon="edit" className="wide" onClick={() => setEditing(true)}>
            Change your bio or picture
          </Button>
        ))}
      {shown.place && (
        <Button icon="star" className="wide" onClick={onLeaders}>
          Number {number(shown.place)} on the leaderboard
        </Button>
      )}
      {shown.tie === 'fellow' ? (
        <Button icon="eye" className="wide" onClick={() => onFellow(name)}>
          See what their characters have been up to
        </Button>
      ) : (
        !shown.yours && <TieButtons handler={{ name, tie: shown.tie }} send={send} />
      )}
      {shown.living > 0 ? (
        <>
          <h3 className="head">Watching over</h3>
          <ul className="list">
            {shown.people.map((p) => (
              <PersonRow key={p.id} p={p} handler={null} onOpen={onOpen} />
            ))}
          </ul>
          <Pager finder={{ shown, turn: setPage }} />
        </>
      ) : (
        <p className="card dim">{shown.yours ? 'You aren’t' : `${name} isn’t`} watching over anyone yet.</p>
      )}
    </Sheet>
  )
}

function Editor({ profile, send, onDone }: { profile: HandlerProfile; send: Send; onDone: () => void }) {
  const [bio, setBio] = useState(profile.bio)
  const [problem, setProblem] = useState('')
  const picker = useRef<HTMLInputElement>(null)

  const pick = async (file: File | undefined) => {
    if (!file) return

    const jpeg = await shrink(file)

    setProblem(jpeg ? '' : 'We couldn’t open that picture. Try a JPEG or PNG.')
    if (jpeg) send({ t: 'picture', jpeg })
  }

  return (
    <form className="card editor" onSubmit={(e) => (e.preventDefault(), send({ t: 'bio', bio }), onDone())}>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        aria-label="Picture"
        hidden
        onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ''))}
      />
      <div className="two">
        <Button onClick={() => picker.current?.click()}>{profile.picture ? 'Change picture' : 'Add a picture'}</Button>
        {profile.picture && <Button onClick={() => send({ t: 'picture', jpeg: null })}>Remove picture</Button>}
      </div>
      {problem && <p className="problem">{problem}</p>}
      <label htmlFor="bio">Bio</label>
      <textarea id="bio" rows={3} maxLength={BIO_MAX} value={bio} onChange={(e) => setBio(e.target.value)} />
      <small className="dim">
        {bio.length} of {BIO_MAX}. Everyone who plays can see your bio and picture.
      </small>
      <div className="two">
        <Button onClick={onDone}>Cancel</Button>
        <Button main type="submit">
          Save bio
        </Button>
      </div>
    </form>
  )
}
