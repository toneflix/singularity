import {
  Calendar,
  clockText,
  isNight,
  weekday,
  weatherWords,
  type NewLife,
  type PersonDetail,
  type PlaceId,
  type StoryEvent,
} from '@singularity/shared'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { AsksPage } from './people/Asks.tsx'
import { returned } from '../lib/away.ts'
import { Button, EventRow, Face, NEEDS, Need, Sheet, number } from '../components/ui/bits.tsx'
import { CityMap } from '../components/city/CityMap.tsx'
import { Curtain } from '../components/ui/Curtain.tsx'
import { Creator } from './create/Creator.tsx'
import { capital } from '../lib/words.ts'
import { ViewKeeper } from '../city/lastView.ts'
import type { Found } from '../city/follow.ts'
import { Gate, Waiting } from './accounts/Gate.tsx'
import { HomesPage } from './property/Homes.tsx'
import { FellowsPage } from './handlers/Fellows.tsx'
import { Icon } from '../components/ui/icons.tsx'
import { LeadersPage } from './handlers/Leaders.tsx'
import { PeoplePage, PlacePage } from './people/People.tsx'
import { PlansPage } from './payments/Plans.tsx'
import { ProfilePage } from './handlers/Profile.tsx'
import { ShopPage } from './payments/Shop.tsx'
import { PersonBody, type Tab } from './people/PersonSheet.tsx'
import { adminParts, usePath } from '../lib/route.ts'
import { skyIcon } from '../components/city/Sky.tsx'
import { ContentPage } from './settings/ContentPage.tsx'
import { Shown } from '../components/ui/Told.tsx'
import type { Settings } from '../lib/settings.ts'
import { VehiclesPage } from './property/Vehicles.tsx'
import { Welcome } from './accounts/Welcome.tsx'
import { Wheel, type Slice } from '../components/ui/Wheel.tsx'
import { useWorld } from '../lib/world.ts'
import { CityPage } from './city/City.tsx'
import { StoryPage } from './city/Story.tsx'
import { SettingsPage } from './settings/Settings.tsx'
import { ThemesPage } from './settings/Themes.tsx'
import { FellowPageOf } from './handlers/Fellow.tsx'
import { RequestsButton } from '../components/handlers/RequestsButton.tsx'

const Admin = lazy(() => import('./admin/Admin.tsx'))

type Page =
  | 'story'
  | 'people'
  | 'place'
  | 'city'
  | 'homes'
  | 'vehicles'
  | 'theme'
  | 'settings'
  | 'content'
  | 'plans'
  | 'shop'
  | 'away'
  | 'create'
  | 'welcome'
  | 'asks'
  | 'fellows'
  | 'fellow'
  | 'leaders'
  | 'profile'
  | null

/** Wide enough for a page to sit next to the map instead of on top of it. */
const WIDE = '(min-width: 900px)'

const SEEN = 'singularity-never-seen'

/** The game itself, for one handler in one world. */
export function Play({ settings, change }: { settings: Settings; change: (s: Partial<Settings>) => void }) {
  const { world, note, send, open, look, peek, wonder, clock } = useWorld(settings.server, settings.token)
  const [page, setPage] = useState<Page>(null)
  const path = usePath()
  const [person, setPerson] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('life')
  const [menu, setMenu] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [star, setStar] = useState<PersonDetail | null>(null)
  const [away, setAway] = useState<StoryEvent[]>([])

  const mine = world.crowd.people.filter((p) => p.yours)
  const starred = mine.find((p) => p.id === settings.star) ?? mine.find((p) => p.alive) ?? mine[0]
  const starId = starred?.id ?? ''
  const wanted = person ?? (starId || null)

  useEffect(() => open(wanted), [wanted, open, world.state])
  useEffect(() => {
    if (world.person?.id === starId) setStar(world.person)
  }, [world.person, starId])
  useEffect(() => setStar((s) => (s?.id === starId ? s : null)), [starId])

  // Shows what mattered since the last visit.
  const greeted = useRef(false)

  useEffect(() => {
    const last = world.events.at(-1)

    if (world.state !== 'live' || !last) return

    try {
      if (!greeted.current) {
        greeted.current = true

        const seen = Number(localStorage.getItem(SEEN) ?? 0)
        const missed = world.events.filter((e) => e.id > seen && e.weight >= 3)

        if (seen && missed.length >= 3) {
          setAway(missed.slice(-12).reverse())
          setPage('away')
        }
      }

      localStorage.setItem(SEEN, String(last.id))
    } catch {
      return
    }
  }, [world.state, world.events])

  // Finishes adding another way to sign in.
  const [trouble, setTrouble] = useState('')

  useEffect(() => {
    if (world.state !== 'live' || !returned?.connecting) return

    const { ticket, key, problem } = returned

    returned.connecting = false
    setPage('settings')
    setTrouble(problem)
    if (ticket) send({ t: 'connect', ticket, key })
  }, [world.state])

  // Points a handler with nobody towards someone to watch over.
  const welcomed = useRef(false)

  useEffect(() => {
    if (world.state !== 'live' || welcomed.current) return

    welcomed.current = true
    if (!world.crowd.people.some((p) => p.yours && p.alive)) setPage((now) => (now === 'settings' ? now : 'welcome'))
  }, [world.state])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches('input,textarea')) return
      if (e.key === 'm') setMenu((x) => !x)
      if (e.key === 'Escape') (setMenu(false), setPage(null), setPerson(null))
    }

    addEventListener('keydown', key)

    return () => removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    if (!world.born) return
    change({ star: world.born })
    setPage(null)
    setPerson(world.born)
    setTab('life')
  }, [world.born])

  const [fellow, setFellow] = useState('')
  const [profile, setProfile] = useState('')
  /** What to go back to from a profile. */
  const [before, setBefore] = useState<{ page: Page; person: string | null }>({ page: null, person: null })
  const [buyFor, setBuyFor] = useState('')
  const [place, setPlace] = useState<PlaceId>('square')
  const [loaded, setLoaded] = useState(0)
  const [opening, setOpening] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [draft, setDraft] = useState<NewLife | null>(null)

  // Shows a handler their question once it's been asked.
  useEffect(() => {
    if (note?.what === 'ask' || (note?.what === 'create' && page === 'create')) (setPerson(null), setPage('asks'))
  }, [note])

  useEffect(() => {
    if (world.draft) (setDraft(world.draft), setPerson(null), setPage('create'))
  }, [world.draft])
  useEffect(() => {
    if (page !== 'create') setDraft(null)
  }, [page])

  const keeper = useMemo(
    () => (settings.resume ? new ViewKeeper(`${settings.server} ${world.handler}`) : null),
    [settings.resume, settings.server, world.handler],
  )
  const names = useMemo(() => new Map([...world.known].map(([id, p]) => [id, p.name])), [world.known])

  if (world.state === 'door') return <Gate problem={world.problem} settings={settings} change={change} />
  if (!world.city) return <Waiting lost={world.state === 'lost'} onLeave={() => change({ server: '', token: '' })} />

  const office = adminParts(path)

  if (office)
    return (
      <Suspense fallback={null}>
        <Admin parts={office} world={world} note={note} send={send} />
      </Suspense>
    )

  const now = world.city!.time
  const calendar = new Calendar(world.city!.baseYear)
  const starName = starred?.name ?? ''
  const show = (id: string, t: Tab = 'life') => {
    setPage(null)
    setPerson(id)
    setTab(t)
  }

  const resume = (who: Found | null) => {
    if (who) look({ find: who.id })
    setFound(who)
  }

  const find = (id: string) => {
    if (!matchMedia(WIDE).matches) setPerson(null)
    look({ find: id })
    setFound({ id })
  }

  const pick = (s: Slice) => {
    setMenu(false)

    if (!starred && (s === 'mind' || s === 'whisper' || s === 'money')) {
      setPerson(null)

      return setPage('welcome')
    }

    if (s === 'mind') return show(starId, 'mind')

    if (s === 'whisper' || s === 'money') {
      show(starId)

      return void setTimeout(
        () => document.getElementById(s === 'whisper' ? 'whisper-text' : 'gift-amount')?.focus(),
        350,
      )
    }

    setPerson(null)
    setPage(s)
  }

  const waiting = world.city!.asks.filter((a) => a.incoming).length
  const ask = () => (setPerson(null), setPage('asks'))
  const plans = () => (setPerson(null), setPage('plans'))
  const shopFor = (id: string) => (setPerson(null), setBuyFor(id), setPage('shop'))
  const fellows = () => (setPerson(null), setPage('fellows'))
  const showPlace = (at: PlaceId) => (setPerson(null), setPlace(at), setPage('place'))
  const showFellow = (name: string) => (setPerson(null), setFellow(name), setPage('fellow'))
  const showProfile = (name: string) => {
    setBefore({ page, person })
    setProfile(name)
    setPerson(null)
    setPage('profile')
  }
  const shut = () => (setPage(null), setPerson(null))
  const opened = person && world.person?.id === person ? world.person : null

  return (
    <Shown looks={world.known} content={world.content} wonder={wonder}>
      <Curtain share={loaded} state={opening} />
      <main className={person || page ? 'with-sheet' : ''} inert={opening !== 'ready'}>
        <CityMap
          crowd={world.crowd}
          time={now}
          weather={world.city!.weather}
          bubbles={settings.bubbles}
          controls={settings.controls}
          chosen={person}
          focus={starred?.place ?? 'square'}
          found={found}
          keeper={keeper}
          onResume={resume}
          beside={!!person && matchMedia(WIDE).matches}
          onOpen={show}
          onLook={look}
          indoors={world.indoors}
          onPeek={peek}
          onCrowd={showPlace}
          onProgress={setLoaded}
          clock={clock}
          onReady={setOpening}
        />
        {settings.overlay && (
          <>
            {starred ? (
              <button type="button" className="me" onClick={() => show(starId)}>
                <Face id={starId} name={starName} size={64} />
                <span>
                  <strong>{starName}</strong>
                  {starred.alive ? starred.doing : 'Rest in peace'}
                </span>
              </button>
            ) : (
              <Button main icon="eye" className="find" onClick={() => setPage('welcome')}>
                Find someone to watch over
              </Button>
            )}
            <div className="asked">
              {waiting > 0 && (
                <Button main icon="talk" onClick={ask}>
                  {waiting === 1 ? 'A question for you' : `${waiting} questions for you`}
                </Button>
              )}
              {world.requests > 0 && <RequestsButton requests={world.requests} onClick={fellows} />}
            </div>
            <div className="corner">
              {star && (
                <div className="cash">
                  <i>H</i>
                  {number(star.bank + star.cash)}
                </div>
              )}
              <div className="time clock">
                {weekday(now).slice(0, 3)}, {clockText(now)}
                <span>{calendar.year(now)}</span>
              </div>
              <button type="button" className="time" onClick={() => (setPerson(null), setPage('city'))}>
                <Icon name={skyIcon(world.city!.weather.sky, isNight(now))} size={16} />
                <span className="sr">{capital(weatherWords(world.city!.weather))}, </span>
                {world.city!.weather.temperature}°C
              </button>
            </div>
            {star?.alive && (
              <div className="needs">
                {NEEDS.map((n) => (
                  <Need key={n.key} need={n} value={star.needs[n.key]} />
                ))}
              </div>
            )}
          </>
        )}
        {settings.hints && !person && !page && (
          <p className="hint">
            <Icon name="hint" size={17} />
            Drag to look around, tap anyone
          </p>
        )}
        <button type="button" className="menu" aria-label="Open the menu" onClick={() => setMenu(true)}>
          <Icon name="star" size={34} />
        </button>
        {menu && (
          <Wheel star={starName} settings={settings} change={change} onPick={pick} onClose={() => setMenu(false)} />
        )}

        {person && (
          <Sheet
            key={person}
            title={opened?.name ?? names.get(person) ?? ''}
            onClose={shut}
            extra={
              opened?.alive && (
                <Button icon="pin" onClick={() => find(person)}>
                  Show on map
                </Button>
              )
            }
          >
            {opened ? (
              <PersonBody
                p={opened}
                now={now}
                tab={tab}
                setTab={setTab}
                send={send}
                onOpen={show}
                star={starId === person}
                onStar={() => change({ star: person })}
                slots={world.city!.slots}
                funds={world.city!.handlerCash}
                speed={world.city!.speed}
                mine={mine.filter((p) => p.alive)}
                asks={world.city!.asks}
                onAsks={ask}
                watcher={world.watcher?.of === person ? world.watcher.watcher : null}
                onFellow={showFellow}
                onProfile={showProfile}
                onPlans={plans}
                onShop={() => shopFor(person)}
              />
            ) : (
              <p className="dim">One moment…</p>
            )}
          </Sheet>
        )}
        {page === 'story' && (
          <StoryPage
            world={world}
            names={names}
            now={now}
            calendar={calendar}
            onOpen={show}
            onClose={shut}
            older={() => send({ t: 'story', before: world.events[0]?.id ?? 0 })}
          />
        )}
        {page === 'away' && (
          <Sheet title="While you were away" onClose={shut}>
            <ul className="list">
              {away.map((e) => (
                <EventRow key={e.id} event={e} now={now} calendar={calendar} names={names} onOpen={show} />
              ))}
            </ul>
            <Button main className="wide" onClick={shut}>
              Back to Saltmere
            </Button>
          </Sheet>
        )}
        {page === 'people' && (
          <PeoplePage
            listing={world.listing}
            latest={world.events.at(-1)?.id ?? 0}
            asks={world.city!.asks.length}
            send={send}
            onOpen={show}
            onClose={shut}
            onCreate={() => setPage('create')}
            onAsks={ask}
            requests={world.requests}
            onFellows={fellows}
            onLeaders={() => setPage('leaders')}
          />
        )}
        {page === 'place' && (
          <PlacePage
            key={place}
            place={place}
            listing={world.listing}
            latest={world.events.at(-1)?.id ?? 0}
            send={send}
            onOpen={show}
            onClose={shut}
          />
        )}
        {page === 'fellows' && (
          <FellowsPage
            pages={world.fellows}
            changes={world.tiesChanged}
            names={names}
            send={send}
            onOpen={show}
            onFellow={showFellow}
            onProfile={showProfile}
            onClose={shut}
          />
        )}
        {page === 'fellow' && (
          <FellowPageOf
            key={fellow}
            name={fellow}
            life={world.fellow}
            changes={world.tiesChanged}
            known={world.known}
            latest={world.events}
            now={now}
            calendar={calendar}
            names={names}
            send={send}
            onOpen={show}
            onProfile={showProfile}
            onBack={fellows}
          />
        )}
        {page === 'leaders' && (
          <LeadersPage
            board={world.leaders}
            latest={world.events.at(-1)?.id ?? 0}
            send={send}
            onProfile={showProfile}
            onClose={() => setPage('people')}
          />
        )}
        {page === 'profile' && (
          <ProfilePage
            key={profile}
            name={profile}
            profile={world.profile}
            changes={world.tiesChanged}
            latest={world.events.at(-1)?.id ?? 0}
            send={send}
            onOpen={show}
            onFellow={showFellow}
            onLeaders={() => setPage('leaders')}
            onBack={() => (setPage(before.page), setPerson(before.person))}
          />
        )}
        {page === 'asks' && <AsksPage asks={world.city!.asks} send={send} onOpen={show} onClose={shut} />}
        {page === 'welcome' && (
          <Welcome
            handler={world.handler}
            listing={world.listing}
            latest={world.events.at(-1)?.id ?? 0}
            send={send}
            city={world.city!}
            onOpen={show}
            onCreate={() => setPage('create')}
            onClose={shut}
          />
        )}
        {page === 'create' && (
          <Creator
            known={world.known}
            listing={world.listing}
            city={world.city!}
            send={send}
            problem={note?.bad ? note.id : null}
            start={draft}
            onPlans={plans}
            onClose={shut}
          />
        )}
        {page === 'city' && (
          <CityPage
            world={world}
            calendar={calendar}
            onClose={shut}
            onHomes={() => setPage('homes')}
            onVehicles={() => setPage('vehicles')}
            onShop={() => shopFor(starId)}
          />
        )}
        {page === 'homes' && (
          <HomesPage
            homes={world.homes}
            latest={world.events.at(-1)?.id ?? 0}
            send={send}
            onOpen={show}
            onClose={shut}
          />
        )}
        {page === 'vehicles' && (
          <VehiclesPage
            vehicles={world.vehicles}
            latest={world.events.at(-1)?.id ?? 0}
            mine={mine.filter((p) => p.alive && p.age >= 18)}
            star={starId}
            funds={world.city!.handlerCash}
            send={send}
            onOpen={show}
            onClose={shut}
          />
        )}
        {page === 'plans' && (
          <PlansPage
            world={world}
            watching={mine.filter((p) => p.alive).length}
            problem={note?.bad ? note.id : null}
            send={send}
            onClose={shut}
          />
        )}
        {page === 'shop' && (
          <ShopPage
            world={world}
            mine={mine.filter((p) => p.alive && p.age >= 3)}
            first={buyFor}
            problem={note?.bad ? note.id : null}
            send={send}
            onClose={shut}
          />
        )}
        {page === 'theme' && <ThemesPage now={settings.theme} pick={(theme) => change({ theme })} onClose={shut} />}
        {page === 'content' && (
          <ContentPage content={world.content} pick={(content) => send({ t: 'content', content })} onClose={shut} />
        )}
        {page === 'settings' && (
          <SettingsPage
            world={world}
            trouble={trouble}
            send={send}
            settings={settings}
            change={change}
            onClose={shut}
            onTheme={() => setPage('theme')}
            onContent={() => setPage('content')}
            onProfile={() => showProfile(world.handler)}
            onPlans={plans}
            onSignOut={() => (send({ t: 'signout' }), change({ token: '' }))}
          />
        )}

        <div className="note-place" role="status">
          {note && (
            <p key={note.id} className={`note ${note.bad ? 'bad' : ''}`}>
              {note.text}
            </p>
          )}
        </div>
        {world.state === 'lost' && <p className="lost">We’ve lost Saltmere for a moment. Reconnecting…</p>}
      </main>
    </Shown>
  )
}
