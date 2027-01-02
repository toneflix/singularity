import {
  START_CONTENT,
  type Checkout,
  WHOLE_CITY,
  WHO_MAX,
  type Account,
  type AdminAnswer,
  type CityGlance,
  type ContentSettings,
  type CrowdView,
  type FellowLife,
  type FromClient,
  type FromServer,
  type Gaze,
  type HandlerProfile,
  type HandlerView,
  type HomeView,
  type IndoorsView,
  type LeaderPage,
  type Methods,
  type NewLife,
  type PeoplePage,
  type PersonDetail,
  type PersonGlance,
  type Quote,
  type Shop,
  type StoryEvent,
  type VehicleView,
} from '@singularity/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { socketAddress } from './settings.ts'
import { type FellowPages, withPage } from './fellows.ts'

/** The last answer for each page of the admin area. */
export type AdminPages = { [P in AdminAnswer['page']]?: Extract<AdminAnswer, { page: P }> }

export interface World {
  state: 'connecting' | 'door' | 'lost' | 'live'
  problem: string
  name: string
  /** The name of the handler who's signed in. */
  handler: string
  /** The people on the map from where this handler is looking. */
  crowd: CrowdView
  /** Everyone this handler has come across lately, by id. */
  known: ReadonlyMap<string, PersonGlance>
  city: CityGlance | null
  events: StoryEvent[]
  person: PersonDetail | null
  /** The page of the People list this handler last asked for. */
  listing: PeoplePage | null
  /** Who watches over the character whose page is open. */
  watcher: { of: string; watcher: HandlerView } | null
  fellows: FellowPages
  /** The fellow this handler last looked at. */
  fellow: FellowLife | null
  leaders: LeaderPage | null
  /** The handler whose profile this one last looked at. */
  profile: HandlerProfile | null
  /** How many handlers are waiting for an answer. */
  requests: number
  /** Goes up when something has changed between this handler and another. */
  tiesChanged: number
  homes: HomeView[] | null
  /** The homes this handler is looking inside on the map. */
  indoors: IndoorsView[]
  vehicles: VehicleView[] | null
  /** The character who has just been created. */
  born: string | null
  /** A character to change, who couldn't arrive the first time. */
  draft: NewLife | null
  /** The ways this handler can sign in, once they've asked. */
  methods: Methods | null
  /** What this handler has asked to see. */
  content: ContentSettings
  /** This handler's plan, and what their role lets them do. */
  account: Account | null
  shop: Shop | null
  /** The transaction that's ready to be paid. */
  checkout: Checkout | null
  quote: Quote | null
  admin: AdminPages
  /** No more old story to fetch. */
  beginning: boolean
}

const NOBODY_HOME: IndoorsView[] = []

const EMPTY: World = {
  state: 'connecting',
  problem: '',
  name: '',
  handler: '',
  crowd: { at: 0, people: [], named: [], trips: {}, kerbs: {}, spots: {}, embraces: [], homes: [], rest: {}, bustle: [] },
  known: new Map(),
  city: null,
  events: [],
  person: null,
  listing: null,
  watcher: null,
  fellows: {},
  fellow: null,
  leaders: null,
  profile: null,
  requests: 0,
  tiesChanged: 0,
  homes: null,
  indoors: NOBODY_HOME,
  vehicles: null,
  born: null,
  draft: null,
  methods: null,
  content: START_CONTENT,
  account: null,
  shop: null,
  checkout: null,
  quote: null,
  admin: {},
  beginning: false,
}

export interface Note {
  text: string
  bad: boolean
  /** What it's an answer to. */
  what: FromClient['t'] | null
  id: number
}

/** The most people to remember at once. */
const MOST_KNOWN = 2000

/** How many pieces of news to tell the time by. */
const SAMPLES = 30

/** How long to gather up people to ask about before asking, in milliseconds. */
const GATHER = 60

/** Remembers these people as they are now, and forgets whoever was seen longest ago. */
function meet(known: World['known'], people: PersonGlance[]) {
  if (!people.length) return known

  const next = new Map(known)

  for (const p of people) {
    next.delete(p.id)
    next.set(p.id, p)
  }

  for (const id of next.keys()) {
    if (next.size <= MOST_KNOWN) break

    next.delete(id)
  }

  return next
}

/** Puts an older page in front of what's already there. */
function withOlder(now: FellowLife | null, page: FellowLife): FellowLife | null {
  if (!page.before) return page
  if (now?.name !== page.name || now.events[0]?.id !== page.before) return now

  return { ...now, events: [...page.events, ...now.events], more: page.more }
}

export function useWorld(server: string, token: string) {
  const [world, setWorld] = useState<World>(EMPTY)
  const [note, setNote] = useState<Note | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const opened = useRef<string | null>(null)
  const gaze = useRef<Gaze>(WHOLE_CITY)
  const quickest = useRef<number[]>([])
  const peeking = useRef<string[]>([])
  const asked = useRef({ ids: new Set<string>(), next: [] as string[] })

  const send = useCallback((m: FromClient) => {
    if (socket.current?.readyState !== WebSocket.OPEN)
      return setNote({ text: 'You’re offline. Hang on while we reconnect.', bad: true, what: null, id: Date.now() })
    socket.current.send(JSON.stringify(m))
  }, [])

  /** Sends something the handler didn't ask for themselves, so it can be dropped while they're offline. */
  const mention = useCallback((m: FromClient) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(m))
  }, [])

  /** Says where the handler is looking, or who they're looking for. */
  const look = useCallback(
    (some: Partial<Gaze>) => {
      gaze.current = { ...gaze.current, ...some }
      mention({ t: 'look', ...gaze.current })
    },
    [mention],
  )

  /** The server's clock, going by the news that got here quickest. */
  const clock = useCallback(() => performance.now() + (quickest.current.length ? Math.max(...quickest.current) : 0), [])

  const heard = (at: number) => {
    quickest.current = [...quickest.current, at - performance.now()].slice(-SAMPLES)
  }

  /** Looks inside some homes on the map, or none. */
  const peek = useCallback(
    (homes: string[]) => {
      peeking.current = homes
      setWorld((w) => ({ ...w, indoors: NOBODY_HOME }))
      mention({ t: 'peek', homes })
    },
    [mention],
  )

  /** Asks who someone is, once. */
  const wonder = useCallback(
    (id: string) => {
      const { ids, next } = asked.current

      if (ids.has(id)) return

      ids.add(id)
      if (next.push(id) > 1) return

      setTimeout(() => {
        const all = next.splice(0)

        for (let i = 0; i < all.length; i += WHO_MAX) mention({ t: 'who', ids: all.slice(i, i + WHO_MAX) })
      }, GATHER)
    },
    [mention],
  )

  const open = useCallback(
    (id: string | null) => {
      opened.current = id
      setWorld((w) => (w.person?.id === id ? w : { ...w, person: null }))
      if (socket.current?.readyState === WebSocket.OPEN) send({ t: 'open', id })
    },
    [send],
  )

  useEffect(() => {
    const address = socketAddress(server)

    if (!address)
      return setWorld({
        ...EMPTY,
        state: 'door',
        problem: server ? 'That address doesn’t look right.' : 'Type in the address of the world you’d like to visit.',
      })

    let over = false
    let tries = 0
    let again: ReturnType<typeof setTimeout> | undefined
    const connect = () => {
      const ws = new WebSocket(address)

      socket.current = ws

      let denied = false

      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token } satisfies FromClient))

      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as FromServer

        if ('crowd' in m) heard(m.crowd.at)

        switch (m.t) {
          case 'denied':
            denied = true
            setWorld({ ...EMPTY, state: 'door', problem: m.reason })

            return ws.close()
          case 'welcome':
            tries = 0
            setWorld((w) => ({
              ...w,
              state: 'live',
              problem: '',
              name: m.world,
              handler: m.handler,
              content: m.content,
              account: m.account,
              crowd: m.crowd,
              known: meet(w.known, m.crowd.people),
              city: m.city,
              events: m.events,
              requests: m.requests,
              tiesChanged: w.tiesChanged + 1,
              beginning: false,
            }))
            asked.current.ids.clear()
            ws.send(JSON.stringify({ t: 'look', ...gaze.current } satisfies FromClient))
            if (peeking.current.length) ws.send(JSON.stringify({ t: 'peek', homes: peeking.current } satisfies FromClient))
            if (opened.current) ws.send(JSON.stringify({ t: 'open', id: opened.current } satisfies FromClient))

            return
          case 'pulse':
            return setWorld((w) => ({
              ...w,
              crowd: m.crowd,
              known: meet(w.known, m.crowd.people),
              city: m.city,
              events: m.events.length ? [...w.events, ...m.events].slice(-600) : w.events,
            }))
          case 'person':
            return setWorld((w) => (m.person.id === opened.current ? { ...w, person: m.person } : w))
          case 'people':
            return setWorld((w) => ({
              ...w,
              listing: m.page,
              known: meet(w.known, m.page.people.map((p) => p.person)),
            }))
          case 'view':
            return setWorld((w) => ({ ...w, crowd: m.crowd, known: meet(w.known, m.crowd.people) }))
          case 'who':
            return setWorld((w) => ({ ...w, known: meet(w.known, m.people) }))
          case 'watcher':
            return setWorld((w) => ({ ...w, watcher: m }))
          case 'fellows':
            return setWorld((w) => ({ ...w, fellows: withPage(w.fellows, m.page) }))
          case 'ties':
            if (m.news) setNote({ text: m.news, bad: false, what: null, id: Date.now() })

            return setWorld((w) => ({ ...w, requests: m.requests, tiesChanged: w.tiesChanged + 1 }))
          case 'fellow':
            return setWorld((w) => ({ ...w, fellow: withOlder(w.fellow, m.life) }))
          case 'leaders':
            return setWorld((w) => ({ ...w, leaders: m.board }))
          case 'profile':
            return setWorld((w) => ({ ...w, profile: m.profile }))
          case 'homes':
            return setWorld((w) => ({ ...w, homes: m.homes }))
          case 'indoors':
            return setWorld((w) => ({ ...w, indoors: m.homes }))
          case 'vehicles':
            return setWorld((w) => ({ ...w, vehicles: m.vehicles }))
          case 'older':
            return setWorld((w) => {
              const first = w.events[0]?.id ?? Infinity
              const fresh = m.events.filter((x) => x.id < first)

              return { ...w, events: [...fresh, ...w.events], beginning: !fresh.length }
            })
          case 'content':
            return setWorld((w) => ({ ...w, content: m.content }))
          case 'methods':
            return setWorld((w) => ({ ...w, methods: m.methods }))
          case 'account':
            return setWorld((w) => ({ ...w, account: m.account }))
          case 'shop':
            return setWorld((w) => ({ ...w, shop: m.shop }))
          case 'checkout':
            return setWorld((w) => ({ ...w, checkout: m.checkout }))
          case 'quote':
            return setWorld((w) => ({ ...w, quote: m.quote }))
          case 'admin':
            return setWorld((w) => ({ ...w, admin: { ...w.admin, [m.answer.page]: m.answer } }))
          case 'draft':
            return setWorld((w) => ({ ...w, draft: m.life }))
          case 'born':
            setWorld((w) => ({ ...w, born: m.id }))

            return setNote({ text: m.message, bad: false, what: null, id: Date.now() })
          case 'done':
          case 'sorry':
            return setNote({ text: m.message, bad: m.t === 'sorry', what: m.t === 'done' ? m.what : null, id: Date.now() })
        }
      }

      ws.onclose = () => {
        if (over || denied) return
        setWorld((w) => ({ ...w, state: 'lost' }))
        again = setTimeout(connect, Math.min(15_000, 800 * 2 ** tries++))
      }
    }

    setWorld((w) => ({ ...EMPTY, person: w.person }))
    connect()

    return () => {
      over = true
      clearTimeout(again)
      socket.current?.close()
    }
  }, [server, token])

  useEffect(() => {
    if (!note) return

    const t = setTimeout(() => setNote(null), 5000)

    return () => clearTimeout(t)
  }, [note])

  return { world, note, send, open, look, peek, wonder, clock }
}
