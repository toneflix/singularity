import { PLACES, findHome, stageOf, type CrowdView, type Gaze, type IndoorsView, type PersonGlance, type PlaceId, type Weather } from '@singularity/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { Face, number } from '../ui/bits.tsx'
import { City } from '../../city/City.ts'
import { Hands } from '../../city/Hands.ts'
import { ViewKeeper, type LastView } from '../../city/lastView.ts'
import type { Peek } from '../../city/home/Indoors.ts'
import { pinOf, standingAt } from '../../city/standing.ts'
import { StreetLife } from '../../city/StreetLife.ts'
import { capital } from '../../lib/words.ts'
import { Floors } from './Floors.tsx'
import { useFollow, type Found } from '../../city/follow.ts'
import { ViewControls } from './ViewControls.tsx'
import { still } from '../../lib/motion.ts'
import { Told } from '../ui/Told.tsx'

/** How much of a wide screen an open page covers. */
const PAGE = 440

/** Closer than this many metres, people outdoors have their names over their own heads. */
const NAMED = 62

/** How close the view goes to show someone outdoors, and someone inside. */
const CLOSE_UP = 26
const OUTSIDE = 62
const AT_HOME = 19

/** How long to wait between saying where the view is, in milliseconds, and how far it has to have moved. */
const LOOKING = 800
const MOVED = 0.12

/** How often to keep the view for next time, in milliseconds. */
const KEEPS = 1000

/** Nobody's character, so they're only named while they can be seen. */
const isUnwatched = (p: PersonGlance) => p.kind === 'npc' || p.free

const isOut = (p: PersonGlance) => !p.asleep && stageOf(p.age).id !== 'baby' && !!standingAt(p.place, 0)

const Bubble = ({ text, left = 0, up }: { text: string; left?: number; up?: number }) => (
  <div className="bubble" style={{ left, bottom: up }}>
    <Told text={text} still />
  </div>
)

export function CityMap({
  crowd,
  time,
  weather,
  bubbles,
  controls,
  chosen,
  focus,
  found,
  keeper,
  onResume,
  beside,
  onOpen,
  onLook,
  indoors,
  onPeek,
  onCrowd,
  onProgress,
  onReady,
  clock,
}: {
  crowd: CrowdView
  time: number
  weather: Weather
  bubbles: boolean
  /** Whether the zoom and turn buttons show. */
  controls: boolean
  chosen: string | null
  focus: PlaceId
  found: Found | null
  /** Keeps the view for next time, or null to start afresh every time. */
  keeper: ViewKeeper | null
  /** Says who the handler was following when they left, if anyone. */
  onResume: (found: Found | null) => void
  /** Whether a page is open next to the map. */
  beside: boolean
  onOpen: (id: string) => void
  /** Says where the view is, so the right people are sent. */
  onLook: (at: Partial<Gaze>) => void
  /** The homes being looked at, as far as this handler may see them. */
  indoors: IndoorsView[]
  /** Says which homes to send. */
  onPeek: (homes: string[]) => void
  /** Opens the list of everyone at a place. */
  onCrowd: (place: PlaceId) => void
  /** The server's clock, in milliseconds. */
  clock: () => number
  /** Says how much of the city has loaded, from 0 to 1. */
  onProgress: (share: number) => void
  /** Says when there's something to see, or that the city couldn't be loaded. */
  onReady: (how: 'ready' | 'failed') => void
}) {
  const { rest, spots } = crowd
  const homes = crowd.homes.join()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const city = useRef<City | null>(null)
  const labels = useRef(new Map<string, HTMLElement>())
  const pins = useRef(new Map<PlaceId, HTMLElement>())
  const [first] = useState(focus)
  const [last] = useState<LastView | null>(() => keeper?.read() ?? null)
  const touched = useRef(false)
  const [travelling, setTravelling] = useState<ReadonlySet<string>>(new Set())
  const [life] = useState(() => new StreetLife(setTravelling))
  const people = useMemo(() => life.placed(crowd), [life, crowd, travelling])
  const [state, setState] = useState<'building' | 'ready' | 'missing'>('building')
  const [near, setNear] = useState(false)
  const [peek, setPeek] = useState<Peek | null>(null)
  const now = useRef({ time, weather })
  const named = useMemo(() => new Set(crowd.named), [crowd])
  const unwatched = useRef(new Set<string>())
  const told = useRef({ x: 0, z: 0, far: 0, at: 0 })

  now.current = { time, weather }

  /** Where someone is, and the home they're in if they're inside one. */
  const locate = (person: PersonGlance) => {
    const head = city.current!.headOf(life.holderOf(person.id))
    const home = !travelling.has(person.id) && person.place !== 'sea' && person.address ? findHome(person.address) : null
    const inside = home?.building.street === person.place ? home : null

    return { head, inside, at: head ?? life.whereabouts(person.id) ?? inside?.building ?? pinOf(person.place) }
  }

  /** Moves the view towards someone, and says whether it's there yet. */
  const approach = (id: string, seconds: number) => {
    const person = people.find((p) => p.id === id)
    const eye = city.current?.eye

    if (!person || !eye) return state === 'missing'
    if (!person.alive) return true

    const { head, inside, at: to } = locate(person)
    const { goal } = eye
    const far = found?.wide ? goal.far : Math.min(goal.far, inside ? AT_HOME : head ? CLOSE_UP : OUTSIDE)
    const there = Math.hypot(to.x - goal.x, to.z - goal.z) < 0.1 && goal.far - far < 0.1
    const share = there || still() || state === 'building' ? 1 : 1 - Math.exp(-seconds * 4)
    const ease = (from: number, to: number) => from + (to - from) * share

    eye.aim({ x: ease(goal.x, to.x), z: ease(goal.z, to.z), far: ease(goal.far, far) })

    if (inside) city.current!.indoors.seek(life.holderOf(id), person.address!, inside.floor)

    return there && eye.rested && state !== 'building'
  }

  const { marked, letGo, tracked } = useFollow(found, { approach, travelling: (id) => life.whereabouts(id) !== null })

  useEffect(() => {
    if (keeper) onResume(last?.who ? { id: last.who, wide: last.view.far > OUTSIDE + 1 } : null)
  }, [])

  /** Whether the spot where someone is can be seen on the screen. */
  const isShown = (id: string) => {
    const person = people.find((p) => p.id === id)
    const { eye } = city.current!
    const at = person && locate(person).at
    const on = at && eye.screen(new Vector3(at.x, eye.level, at.z))

    return !!on && on.x > 0 && on.x < eye.width - eye.covered && on.y > 0 && on.y < eye.height
  }

  const keepView = () => {
    if (!keeper || !city.current) return

    const { eye, indoors } = city.current
    const open = indoors.open && peek?.floor != null ? { building: peek.building.id, floor: peek.floor } : null

    if (touched.current && tracked.current && !isShown(tracked.current)) tracked.current = null

    touched.current = false
    keeper.write({ view: eye.goal, who: tracked.current, inside: open })
  }
  const keeping = useRef(keepView)

  keeping.current = keepView

  useEffect(() => {
    if (state !== 'ready') return

    const now = () => keeping.current()
    const timer = setInterval(now, KEEPS)

    addEventListener('pagehide', now)

    return () => {
      clearInterval(timer)
      removeEventListener('pagehide', now)
    }
  }, [state])

  /** Stops following, because the handler has moved the map themselves. */
  const takeOver = useCallback(() => {
    touched.current = true
    letGo()
  }, [letGo])

  /** Keeps names over the people and places they belong to. */
  const label = useCallback((of: City) => {
    const put = (el: HTMLElement, at: Parameters<typeof of.eye.screen>[0] | null, size = () => 1) => {
      const on = at && of.eye.screen(at)

      el.style.visibility = on ? '' : 'hidden'
      if (on) el.style.transform = `translate(${on.x}px,${on.y}px) scale(${size()})`
    }
    const { far } = of.eye.now
    const pin = Math.min(1.1, Math.max(0.7, 95 / far))

    for (const [id, el] of labels.current) {
      const head = of.headOf(id)

      put(el, head && (!unwatched.current.has(id) || of.sees(head)) ? head : null)
    }
    for (const [place, el] of pins.current) put(el, of.indoors.open?.building.street === place ? null : of.above(place), () => pin)

    setNear((was) => far < (was ? NAMED * 1.08 : NAMED))

    const { x, z } = of.eye.now
    const was = told.current
    const at = performance.now()

    if (at - was.at < LOOKING || Math.hypot(x - was.x, z - was.z) + Math.abs(far - was.far) < far * MOVED) return

    told.current = { x, z, far, at }
    onLook({ x, z, far })
  }, [onLook])

  useEffect(() => {
    let made: City

    try {
      made = new City(canvas.current!, life, () => ({ ...now.current, clock: clock() }), still(), first, {
        progress: onProgress,
        ready: () => (setState('ready'), onReady('ready')),
        failed: () => onReady('failed'),
      })
    } catch {
      return (setState('missing'), onReady('ready'))
    }

    const el = box.current!
    const fit = new ResizeObserver(() => made.fit(el.clientWidth, el.clientHeight))
    const hands = new Hands(el, made.eye, takeOver)

    city.current = made
    if (last) made.resume(last)
    made.peeked = setPeek
    made.after = () => label(made)
    made.fit(el.clientWidth, el.clientHeight)
    fit.observe(el)

    return () => {
      city.current = null
      fit.disconnect()
      hands.dispose()
      made.dispose()
    }
  }, [life, first, last, label, takeOver, onProgress, onReady, clock])

  useEffect(() => life.update(crowd, still()), [life, crowd])
  useEffect(() => city.current?.populate(people, travelling, spots), [people, travelling, spots])

  const watched = useMemo(() => new Set(homes ? homes.split(',') : []), [homes])
  const looking = peek && peek.floor !== null ? peek.building.floors[peek.floor]!.map((u) => u.id).join() : ''

  useEffect(() => {
    const homes = still() ? indoors.map((h) => ({ ...h, embraces: [] })) : indoors

    city.current?.indoors.fill(homes, watched, travelling)
  }, [indoors, watched, travelling])
  useEffect(() => onPeek(looking ? looking.split(',') : []), [looking, onPeek])
  useEffect(() => {
    if (city.current) city.current.eye.covered = beside ? PAGE : 0
  }, [beside])

  /** Everyone at home on the floor that's open. */
  const home = useMemo(
    () => new Map(looking ? indoors.flatMap((h) => h.people.filter((p) => !travelling.has(p.id)).map((p) => [p.id, p])) : []),
    [looking, indoors, travelling],
  )

  const { groups, apart, more } = useMemo(() => {
    const groups = new Map<PlaceId, PersonGlance[]>()
    const apart: PersonGlance[] = [...home.values()]
    const more = { ...rest }

    for (const p of people) {
      if (home.has(p.id)) continue

      const unnamed = isUnwatched(p) && p.id !== marked

      const followed = near || (unnamed && named.has(p.id))

      if (travelling.has(p.id) ? stageOf(p.age).id !== 'baby' : p.alive && followed && isOut(p)) apart.push(p)
      else if (!p.alive || travelling.has(p.id)) continue
      else if (unnamed) more[p.place] = (more[p.place] ?? 0) + 1
      else groups.set(p.place, [...(groups.get(p.place) ?? []), p])
    }

    for (const place of Object.keys(more) as PlaceId[]) if (!groups.has(place)) groups.set(place, [])

    return { groups, apart, more }
  }, [people, rest, travelling, near, marked, named, home])

  unwatched.current = useMemo(
    () => new Set(apart.filter((p) => isUnwatched(p) && p.id !== marked && !home.has(p.id)).map((p) => p.id)),
    [apart, marked, home],
  )

  /** The places where someone is named. */
  const shown = useMemo(
    () => new Set([...groups].flatMap(([place, here]) => (here.length ? place : [])).concat(apart.flatMap((p) => (travelling.has(p.id) ? [] : p.place)))),
    [groups, apart, travelling],
  )

  /** Whoever spoke last at each place. */
  const speaking = useMemo(() => {
    const last = new Map<PlaceId, PersonGlance>()

    if (bubbles)
      for (const p of people)
        if (
          p.bubble &&
          !travelling.has(p.id) &&
          (!isUnwatched(p) || isOut(p) || home.has(p.id)) &&
          p.bubble.at > (last.get(p.place)?.bubble?.at ?? -Infinity)
        )
          last.set(p.place, p)

    return new Set([...last.values()].map((p) => p.id))
  }, [people, travelling, bubbles, home])

  const holder = marked && life.holderOf(marked)
  const keep = <K,>(all: Map<K, HTMLElement>, key: K) => (el: HTMLElement | null) => {
    if (!el) return

    all.set(key, el)

    return () => void all.delete(key)
  }
  /** Counts go over the names of people standing around them, and under them from further away. */
  const layer = (here: PersonGlance[]) => {
    if (!here.length) return near ? 4 : 1
    if (here.some((p) => p.id === marked)) return 4

    return here.some((p) => speaking.has(p.id)) ? 3 : 2
  }
  const press = (act: (eye: City['eye']) => void) => {
    takeOver()
    if (city.current) act(city.current.eye)
  }

  return (
    <div ref={box} className="map" tabIndex={0} role="group" aria-label="Saltmere, a harbour city">
      <canvas ref={canvas} className={`scene ${state}`} aria-hidden="true" />
      {state === 'missing' && (
        <p className="no-scene">This browser can’t show the city in 3D. Everyone’s still on the People page.</p>
      )}
      {state === 'ready' &&
        [...groups].map(([place, here]) => {
          const columns = Math.max(1, Math.min(here.length, here.length > 4 ? 3 : 2))
          const rows = Math.ceil(here.length / columns)
          const left = more[place] ?? 0
          const speaker = here.findIndex((p) => speaking.has(p.id))

          return (
            <div
              key={place}
              ref={keep(pins.current, place)}
              className="spot"
              style={{ zIndex: layer(here) }}
            >
              <div className="crowd" style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}>
                {here.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`pin ${p.yours ? 'yours' : ''} ${p.asleep ? 'asleep' : ''} ${p.id === chosen ? 'chosen' : ''} ${p.id === marked ? 'found' : ''}`}
                    onClick={() => onOpen(p.id)}
                    aria-label={`${p.name}. ${p.doing}`}
                  >
                    <Face id={p.id} name={p.name} size={40} />
                    <b>{p.name}</b>
                    {p.low && !p.asleep && <em>!</em>}
                    {p.asleep && <em className="zz">z</em>}
                  </button>
                ))}
              </div>
              {left > 0 && (
                <button type="button" className={`more ${here.length || (!near && shown.has(place)) ? 'under' : ''}`} onClick={() => onCrowd(place)}>
                  {near && shown.has(place) ? `and ${number(left)} more` : `${capital(PLACES[place].name)}, ${number(left)}`}
                </button>
              )}
              {speaker >= 0 && (
                <Bubble
                  key={here[speaker]!.bubble!.at}
                  text={here[speaker]!.bubble!.text}
                  left={((speaker % columns) - (columns - 1) / 2) * 52}
                  up={(rows - Math.floor(speaker / columns)) * 64 + 2}
                />
              )}
            </div>
          )
        })}
      {state === 'ready' &&
        apart.map((p) => (
          <button
            key={p.id}
            ref={keep(labels.current, p.id)}
            type="button"
            className={`walker ${p.yours ? 'yours' : ''} ${p.id === chosen ? 'chosen' : ''} ${p.id === holder ? 'found' : ''} ${speaking.has(p.id) ? 'speaking' : ''}`}
            onClick={() => onOpen(p.id)}
            aria-label={travelling.has(p.id) && !life.isEmbracing(p.id) ? `${p.name}, on the way to ${PLACES[p.place].name}` : `${p.name}. ${p.doing}`}
          >
            <Face id={p.id} name={p.name} size={26} />
            <b>{p.name}</b>
            {p.low && !p.asleep && <em>!</em>}
            {p.asleep && <em className="zz">z</em>}
            {speaking.has(p.id) && <Bubble key={p.bubble!.at} text={p.bubble!.text} />}
          </button>
        ))}
      {state === 'ready' && peek && (
        <Floors key={peek.building.floors[0]![0]!.id} peek={peek} watched={watched} onFloor={(floor) => (letGo(), (tracked.current = null), city.current?.indoors.choose(floor))} />
      )}
      {state !== 'missing' && controls && (
        <ViewControls
          onZoom={(times) => press((eye) => eye.zoom(times))}
          onTurn={(by) => press((eye) => eye.swing(by))}
        />
      )}
    </div>
  )
}
