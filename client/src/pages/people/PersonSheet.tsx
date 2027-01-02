import {
  COLOURS,
  FELLOW_WORDS,
  GIFT_MAX,
  HOMES,
  SLOTS,
  SPIRITS,
  STANDINGS,
  WHISPER_MAX,
  pieceName,
  toMarkdown,
  type AskView,
  type Change,
  type FromClient,
  type HandlerView,
  type PersonDetail,
  type PersonGlance,
} from '@singularity/shared'
import { useState, type FormEvent } from 'react'
import { Button, Face, NEEDS, Need, daysAgo, number } from '../../components/ui/bits.tsx'
import { Icon } from '../../components/ui/icons.tsx'
import { Inside } from '../../components/property/Inside.tsx'
import { Figure } from '../../components/people/Portrait.tsx'
import { capital, realTime } from '../../lib/words.ts'
import { Told } from '../../components/ui/Told.tsx'
import { AskForm } from '../../components/people/AskForm.tsx'
import { VehiclePicture } from '../../components/property/VehiclePicture.tsx'
import { Watcher } from '../../components/handlers/Watcher.tsx'

export type Tab = 'life' | 'mind' | 'people' | 'memories'

const TABS: { id: Tab; label: string }[] = [
  { id: 'life', label: 'Life' },
  { id: 'mind', label: 'Mind' },
  { id: 'people', label: 'People' },
  { id: 'memories', label: 'Memories' },
]

const EXPOSED = { cold: 'Freezing', soaked: 'Soaked through', hot: 'Far too hot' } as const

const AWARE = {
  unaware: ['Unaware', 'has no idea anyone’s watching.'],
  uneasy: ['Uneasy', 'keeps feeling watched.'],
  convinced: ['Convinced', 'is sure someone’s there.'],
  settled: ['Settled', 'knows, and has made peace with it.'],
} as const

export function PersonBody({
  p,
  now,
  tab,
  setTab,
  send,
  onOpen,
  star,
  onStar,
  funds,
  slots,
  speed,
  mine,
  asks,
  onAsks,
  watcher,
  onFellow,
  onProfile,
  onPlans,
  onShop,
}: {
  p: PersonDetail
  now: number
  tab: Tab
  setTab: (t: Tab) => void
  send: (m: FromClient) => void
  onOpen: (id: string) => void
  star: boolean
  onStar: () => void
  funds: number
  slots: number
  speed: number
  /** Your living characters. */
  mine: PersonGlance[]
  asks: AskView[]
  onAsks: () => void
  /** Who watches over them, when it's somebody else. */
  watcher: HandlerView | null
  onFellow: (name: string) => void
  onProfile: (name: string) => void
  onPlans: () => void
  onShop: () => void
}) {
  const theirs = p.kind === 'character' && p.alive && !p.yours && !p.free
  const tabs = p.yours
    ? TABS
    : TABS.filter((t) => t.id === 'life' || t.id === 'people' || (t.id === 'mind' && p.personality))
  const shown = tabs.some((t) => t.id === tab) ? tab : 'life'

  return (
    <>
      <div className="who">
        <Face id={p.id} name={p.name} size={92} />
        <div>
          <h2>
            {p.name} {p.surname}
          </h2>
          <p className="chips">
            <span className="chip">{p.age ? `${p.age}, ${p.job}` : 'Newborn'}</span>
            <span className="chip accent">{p.tribe}</span>
            <span className="chip">
              {p.kind === 'npc'
                ? 'NPC'
                : p.kind === 'smart_npc'
                  ? 'Smart NPC'
                  : p.mind === 'none'
                    ? 'AI is off'
                    : `${p.mind === 'full' ? 'Full' : 'Basic'} mind`}
            </span>
            {p.exposure && <span className="chip hot">{EXPOSED[p.exposure]}</span>}
          </p>
          <p className="dim">{p.alive ? p.doing : 'Rest in peace'}</p>
        </div>
      </div>
      {p.alive && p.alone && <Alone p={p} now={now} speed={speed} />}
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={shown === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {theirs && shown !== 'mind' && <AskForm key={`ask ${p.id}`} p={p} mine={mine} asks={asks} send={send} onAsks={onAsks} />}
      {theirs && shown === 'life' && <Watcher name={p.name} watcher={watcher} send={send} onFellow={onFellow} onProfile={onProfile} />}
      {shown === 'life' && <Life p={p} send={send} now={now} star={star} onStar={onStar} funds={funds} slots={slots} onPlans={onPlans} onShop={onShop} />}
      {shown === 'mind' && <Mind key={p.id} p={p} now={now} send={send} />}
      {shown === 'people' && <Bonds p={p} onOpen={onOpen} />}
      {shown === 'memories' && (
        <ul className="list">
          {p.memories.map((m) => (
            <li key={m.id} className={m.weight >= 7 ? 'big' : ''}>
              <div>
                <p>
                  <Told text={m.text} />
                </p>
                <small>{daysAgo(now, m.at)}</small>
              </div>
            </li>
          ))}
          {!p.memories.length && (
            <li>
              <p className="dim">Nothing worth remembering yet.</p>
            </li>
          )}
        </ul>
      )}
    </>
  )
}

function Alone({ p, now, speed }: { p: PersonDetail; now: number; speed: number }) {
  return (
    <div className="warning">
      <Icon name="warn" size={30} />
      <p>
        <strong>{p.name} has nobody</strong>
        {p.alone!.until === null
          ? 'They have to find help themselves.'
          : `${speed ? `${realTime(p.alone!.until - now, speed)} left for someone to stop.` : 'Time is paused.'} You can’t tip anyone off.`}
      </p>
    </div>
  )
}

function Life({
  p,
  now,
  send,
  star,
  onStar,
  funds,
  slots,
  onPlans,
  onShop,
}: {
  p: PersonDetail
  now: number
  send: (m: FromClient) => void
  star: boolean
  onStar: () => void
  funds: number
  slots: number
  onPlans: () => void
  onShop: () => void
}) {
  return (
    <>
      {p.free && <Free p={p} slots={slots} onPlans={onPlans} onClaim={() => (send({ t: 'claim', id: p.id }), onStar())} />}
      {p.alive && p.thought && (
        <p className="thought">
          <small>On {p.name}’s mind</small>“<Told text={p.thought} />”
        </p>
      )}
      {p.alive && (
        <div className="needs-row">
          {NEEDS.map((n) => (
            <div key={n.key}>
              <Need need={n} value={p.needs[n.key]} />
              <b>{n.label}</b>
            </div>
          ))}
        </div>
      )}
      {p.alive && p.spirits && <Spirits id={p.spirits} />}
      {p.aim && (
        <div className="card">
          <h3>{p.aim.done ? `${p.name} did it` : `What ${p.name}’s after`}</h3>
          <p>
            <Told text={p.aim.text} />
          </p>
          <div className="bar" role="img" aria-label={`${Math.round(p.aim.progress * 100)}% of the way there`}>
            <s style={{ width: `${p.aim.progress * 100}%` }} />
          </div>
          <small>{p.aim.detail}</small>
        </div>
      )}
      {p.yours && (
        <div className="pair">
          <div className="card">
            <Icon name="bank" />
            <span>In the bank</span>
            <strong>{number(p.bank)}</strong>
          </div>
          <div className="card">
            <Icon name="wallet" />
            <span>In their pocket</span>
            <strong>{number(p.cash)}</strong>
          </div>
        </div>
      )}
      {p.traits.length > 0 && (
        <p className="chips">
          {p.traits.map((t) => (
            <span key={t} className="chip">
              {t}
            </span>
          ))}
        </p>
      )}
      {p.alive && <Living p={p} />}
      {p.yours && p.alive && <Inside p={p} now={now} />}
      {p.alive && p.vehicles.length > 0 && <Wheels p={p} />}
      {p.standing && <Standing standing={p.standing} />}
      {p.age >= 3 && <Clothes p={p} />}
      {p.trust && (
        <p className="card">
          There are <strong>{number(p.trust.amount)}</strong> handsels hidden away for {p.name}.{' '}
          {p.trust.found ? 'Whoever looks after them knows about it now.' : 'Nobody has found out yet.'}
        </p>
      )}
      {p.yours && p.alive && p.age >= 3 && <Whisper key={p.id} p={p} send={send} />}
      {p.yours && p.alive && <Gift p={p} send={send} funds={funds} />}
      {p.yours && p.alive && p.age >= 3 && (
        <Button icon="gift" className="wide" onClick={onShop}>
          Find {p.name} something in the shop
        </Button>
      )}
      {p.yours && p.alive && !star && (
        <Button icon="star" onClick={onStar} className="wide">
          Keep an eye on {p.name}
        </Button>
      )}
    </>
  )
}

function Spirits({ id }: { id: NonNullable<PersonDetail['spirits']> }) {
  const spirits = SPIRITS.find((s) => s.id === id)!

  return (
    <div className={`card spirits ${id}`}>
      <span>Lately</span>
      <strong>{spirits.name}</strong>
      {'hint' in spirits && <small>{spirits.hint}</small>}
    </div>
  )
}

/** Offers a character nobody is watching over. */
function Free({
  p,
  slots,
  onClaim,
  onPlans,
}: {
  p: PersonDetail
  slots: number
  onClaim: () => void
  onPlans: () => void
}) {
  return (
    <div className="card free">
      <h3>Nobody’s watching over {p.name}</h3>
      <p>
        {slots
          ? 'You’ll see what they think and hide, and you can whisper to them.'
          : 'You’re already watching over as many people as your plan allows.'}
      </p>
      {slots > 0 ? (
        <Button main icon="eye" className="wide" onClick={onClaim}>
          Watch over {p.name}
        </Button>
      ) : (
        <Button main icon="star" className="wide" onClick={onPlans}>
          See the plans
        </Button>
      )}
    </div>
  )
}

function Living({ p }: { p: PersonDetail }) {
  const { home, landlord, rent, overdue, owner, lets } = p.living
  const others = p.living.with

  return (
    <div className="card living">
      <Icon name="home" />
      <div>
        <span className="dim">{home ? `Lives in a ${HOMES[home.model].name} at` : 'Lives in'}</span>
        <strong>
          {home ? home.name : p.alone && p.age < 13 ? 'Nowhere yet' : rent ? 'A shared room' : capital(p.home)}
        </strong>
        {owner && <p>Owned by {p.name}</p>}
        {landlord && (
          <p>
            {number(rent)} a week to {landlord.name}
          </p>
        )}
        {overdue > 0 && <p className="owing">{number(overdue)} behind on the rent</p>}
        {others.length > 0 && <p className="dim">With {others.join(', ')}</p>}
        {lets.length > 0 && (
          <>
            <h3>Owns and rents out</h3>
            <ul>
              {lets.map((h) => (
                <li key={h.id}>
                  <b>{h.name}</b>
                  <span>{h.tenant ? `${h.tenant}, ${number(h.rent)} a week` : 'Empty'}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

/** What someone gets about in, and what they hire out. */
function Wheels({ p }: { p: PersonDetail }) {
  return (
    <div className="card wheels">
      <h3>Getting around</h3>
      <ul>
        {p.vehicles.map((v) => (
          <li key={v.id}>
            <VehiclePicture model={v.model} colour={v.colour} size={60} />
            <div>
              <b>{capital(v.name.replace(/^the /, ''))}</b>
              <span>
                {v.owner.id !== p.id
                  ? v.hired
                    ? 'On hire for the day'
                    : `From ${v.owner.name}`
                  : v.broken
                    ? 'Needs fixing'
                    : !v.user
                      ? `For hire at ${number(v.rent)} a day`
                      : v.user.id === p.id
                        ? `${p.name}’s own`
                        : v.hired
                          ? `On hire to ${v.user.name}`
                          : `For ${v.user.name}`}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Standing({ standing }: { standing: NonNullable<PersonDetail['standing']> }) {
  const step = STANDINGS.findIndex((s) => s.id === standing.id)

  return (
    <div className="card standing">
      <span>Standing in town</span>
      <strong>{STANDINGS[step]!.name}</strong>
      <div className="rungs" aria-hidden="true">
        {STANDINGS.map((s, i) => (
          <i key={s.id} className={i <= step ? 'on' : ''} />
        ))}
      </div>
      {standing.reasons.length > 0 && (
        <ul>
          {standing.reasons.map((r) => (
            <li key={r.text} className={r.good ? 'good' : 'bad'}>
              <span aria-hidden="true">{r.good ? '▲' : '▼'}</span>
              <span className="sr">{r.good ? 'Helps: ' : 'Hurts: '}</span>
              {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Clothes({ p }: { p: PersonDetail }) {
  const on = SLOTS.flatMap((slot) => p.wearing[slot] ?? [])
  const favourite = [...p.wardrobe].sort((a, b) => b.liked - a.liked)[0]

  return (
    <div className="card wearing">
      {p.age >= 18 && <Figure look={p.look} age={p.age} wearing={p.wearing} />}
      <div>
        <h3>{p.alive ? 'Wearing today' : 'Last seen wearing'}</h3>
        <ul>
          {on.map((piece) => (
            <li key={piece.slot}>
              <i style={{ background: COLOURS[piece.colour].hex }} />
              {capital(pieceName(piece))}
            </li>
          ))}
        </ul>
        {p.yours && (
          <p className="dim">
            {p.wardrobe.length} things in the wardrobe.
            {favourite && favourite.liked > 1 && ` Favourite: the ${pieceName(favourite)}.`}
          </p>
        )}
      </div>
    </div>
  )
}

function Whisper({ p, send }: { p: PersonDetail; send: (m: FromClient) => void }) {
  const [text, setText] = useState('')
  const go = (e: FormEvent) => {
    e.preventDefault()
    send({ t: 'whisper', id: p.id, text })
    setText('')
  }

  return (
    <form className="card" id="whisper" onSubmit={go}>
      <h3>Whisper to {p.name}</h3>
      <p className="dim">They’ll think it’s their own idea, and they might not listen.</p>
      <label className="sr" htmlFor="whisper-text">
        Your whisper
      </label>
      <input
        id="whisper-text"
        value={text}
        maxLength={WHISPER_MAX}
        onChange={(e) => setText(e.target.value)}
        placeholder="You don’t have to do this alone"
        autoComplete="off"
      />
      <div className="row">
        <small>{p.whispersLeft ? `${p.whispersLeft} left today` : 'None left until tomorrow'}</small>
        <Button main type="submit" disabled={!text.trim() || !p.whispersLeft}>
          Whisper
        </Button>
      </div>
    </form>
  )
}

function Gift({ p, send, funds }: { p: PersonDetail; send: (m: FromClient) => void; funds: number }) {
  const [amount, setAmount] = useState('100')

  if (p.age < 18)
    return (
      <p className="card dim">{p.name} is too young to be sent money.</p>
    )

  const n = Number(amount)

  return (
    <form className="card" onSubmit={(e) => (e.preventDefault(), send({ t: 'gift', id: p.id, amount: n }))}>
      <h3>Send {p.name} some handsels</h3>
      <p className="dim">It’ll look like an old refund from the bank. You’ve got {number(funds)} to give.</p>
      <div className="row">
        <label className="sr" htmlFor="gift-amount">
          How many handsels
        </label>
        <input
          id="gift-amount"
          type="number"
          inputMode="numeric"
          min={1}
          max={GIFT_MAX}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Button main type="submit" disabled={!Number.isInteger(n) || n < 1 || n > Math.min(GIFT_MAX, funds)}>
          Send it
        </Button>
      </div>
    </form>
  )
}

function Bonds({ p, onOpen }: { p: PersonDetail; onOpen: (id: string) => void }) {
  if (!p.relationships.length) return <p className="card dim">{p.name} hasn’t got close to anyone yet.</p>

  return (
    <ul className="list">
      {p.relationships.map((r) => (
        <li key={r.id}>
          <button type="button" className="plain" aria-label={`Open ${r.name}`} onClick={() => onOpen(r.id)}>
            <Face id={r.id} name={r.name} />
          </button>
          <div>
            <strong>
              {r.name}, {r.label}
            </strong>
            {r.note && (
              <p>
                “<Told text={r.note} />”
              </p>
            )}
            {r.because && (
              <p className="because">
                What they remember: <Told text={r.because} />
              </p>
            )}
            <div
              className={`bar ${r.closeness < 0 ? 'cold' : ''}`}
              role="img"
              aria-label={`Closeness ${r.closeness} out of 100`}
            >
              <s style={{ width: `${Math.abs(r.closeness)}%` }} />
            </div>
            {r.owes > 0 && (
              <small>
                {p.name} owes them {number(r.owes)}
              </small>
            )}
            {r.owed > 0 && (
              <small>
                Owes {p.name} {number(r.owed)}
              </small>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

const SECTION = { core: 'Core', traits: 'Traits', beliefs: 'Beliefs', goals: 'Goals' } as const

function Mind({ p, now, send }: { p: PersonDetail; now: number; send: (m: FromClient) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  if (!p.personality) return null

  const [stage, meaning] = AWARE[p.awareness]

  if (draft !== null)
    return (
      <div className="card">
        <h3>PERSONALITY.MD</h3>
        <p className="dim">
          Core lines never change on their own. Add (locked) to the end of any other line to keep it too.
        </p>
        <label className="sr" htmlFor="personality">
          PERSONALITY.MD
        </label>
        <textarea id="personality" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck rows={20} />
        <div className="row">
          <Button onClick={() => setDraft(null)}>Never mind</Button>
          <Button
            main
            icon="check"
            onClick={() => (send({ t: 'personality', id: p.id, markdown: draft }), setDraft(null))}
          >
            Save
          </Button>
        </div>
      </div>
    )

  const changes = p.personality.changes
    .filter((c) => !c.undone)
    .slice(-6)
    .reverse()

  return (
    <>
      {p.yours && (
        <p className="card">
          <strong>{stage}.</strong> {p.name} {meaning}
        </p>
      )}
      <Hidden p={p} />
      {changes.length > 0 && (
        <>
          <h3 className="head">What’s changed</h3>
          {changes.map((c) => (
            <Changed
              key={c.id}
              c={c}
              now={now}
              undo={() => send({ t: 'undo', id: p.id, change: c.id })}
              yours={p.yours}
              canUndo={p.yours && p.alive}
            />
          ))}
        </>
      )}
      {(['core', 'traits', 'beliefs', 'goals'] as const).map((s) => (
        <div key={s}>
          <h3 className="head">
            {SECTION[s]}
            {s === 'core' && (
              <small>
                <Icon name="lock" size={14} /> Only {p.yours ? 'you' : 'their handler'} can change this
              </small>
            )}
          </h3>
          <ul className="lines">
            {p.personality!.sections[s].map((l) => (
              <li key={l.id}>
                <Told text={l.text} />
                {l.locked && s !== 'core' && <Icon name="lock" size={14} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {p.yours && p.alive && (
        <Button icon="edit" className="wide" onClick={() => setDraft(toMarkdown(p.name, p.personality!))}>
          Open PERSONALITY.MD
        </Button>
      )}
      {p.yours && p.alive && (
        <button
          type="button"
          className="card row sharing"
          aria-pressed={p.personalityShared}
          onClick={() => send({ t: 'share', id: p.id, on: !p.personalityShared })}
        >
          {FELLOW_WORDS.many} can read PERSONALITY.MD
          <i className="switch">
            <u />
          </i>
        </button>
      )}
    </>
  )
}

/** What they're keeping to themselves. */
function Hidden({ p }: { p: PersonDetail }) {
  return (
    <>
      {p.secrets.map((s) => (
        <div key={s.id} className="card secret">
          <h3>
            <Icon name={s.out ? 'warn' : 'lock'} size={16} /> {p.name}’s secret
          </h3>
          <p>
            “<Told text={s.text} />”
          </p>
          <small>
            {s.out
              ? 'Everybody knows.'
              : s.knownBy.length
                ? `${s.knownBy.join(', ')} ${s.knownBy.length === 1 ? 'knows' : 'know'}.`
                : 'Nobody knows but you.'}
          </small>
        </div>
      ))}
      {p.knows.length > 0 && (
        <div className="card">
          <h3>What {p.name} knows</h3>
          <ul className="knows">
            {p.knows.map((s) => (
              <li key={s.id}>
                <Icon name="eye" size={16} /> <Told text={s.text} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function Changed({
  c,
  now,
  undo,
  yours,
  canUndo,
}: {
  c: Change
  now: number
  undo: () => void
  yours: boolean
  canUndo: boolean
}) {
  return (
    <div className="card change">
      {c.before && (
        <s>
          <Told text={c.before} />
        </s>
      )}
      {c.after && (
        <strong>
          <Told text={c.after} />
        </strong>
      )}
      {c.because && (
        <p className="dim">
          <Told text={c.because} />
        </p>
      )}
      <div className="row">
        <small>
          {c.by === 'handler' ? (yours ? 'You' : 'Their handler') : 'On their own'}, {daysAgo(now, c.at)}
        </small>
        {canUndo && (
          <Button icon="undo" onClick={undo}>
            Undo
          </Button>
        )}
      </div>
    </div>
  )
}
