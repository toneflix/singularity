import { FELLOW_WORDS, WHOLE_CITY, type Account, type FromClient, type FromServer, type Gaze } from '@singularity/shared'
import type { WebSocket } from 'ws'
import type { Views } from '../views/views.ts'
import type { App } from './app.ts'

/** Messages someone can send in a burst, and how many they earn back each second. */
const BURST = 20
const REFILL = 4
/** Bytes that can wait for a slow connection before it misses a message. */
const MOST_WAITING = 1_000_000

export interface Viewer {
  socket: WebSocket
  /** The website they're on. */
  origin: string
  /** The id of the handler who's signed in. */
  handler: string | null
  token: string
  /** Their sign-in is being checked. */
  entering: boolean
  /** The ids of the handlers they're connected to. */
  fellows: ReadonlySet<string>
  open: string | null
  /** Where they're looking on the map. */
  look: Gaze
  /** The homes they're looking inside. */
  peek: string[]
  lastEvent: number
  tokens: number
  alive: boolean
}

/** Everyone who's connected, and everything they're told. */
export class Room {
  private readonly app: App
  private readonly viewers = new Set<Viewer>()
  /** What the world looked like at the last pulse. */
  private latest: ReturnType<Views['snapshot']> | null = null

  constructor(app: App) {
    this.app = app
  }

  get size() {
    return this.viewers.size
  }

  add(socket: WebSocket, origin: string): Viewer {
    const v: Viewer = {
      socket,
      origin,
      handler: null,
      token: '',
      entering: false,
      fellows: new Set(),
      open: null,
      look: WHOLE_CITY,
      peek: [],
      lastEvent: 0,
      tokens: BURST,
      alive: true,
    }

    this.viewers.add(v)

    return v
  }

  remove(v: Viewer) {
    this.viewers.delete(v)
  }

  /** Everywhere a handler is signed in. */
  of(handler: string) {
    return [...this.viewers].filter((v) => v.handler === handler)
  }

  close() {
    for (const v of this.viewers) v.socket.close(1012, 'Restarting')
  }

  send(v: Viewer, m: FromServer) {
    if (v.socket.readyState === 1 && v.socket.bufferedAmount < MOST_WAITING) v.socket.send(JSON.stringify(m))
  }

  done(v: Viewer, what: FromClient['t'], message: string) {
    this.send(v, { t: 'done', what, message })
    this.sendOpen(v)
  }

  dismiss(who: (v: Viewer) => boolean) {
    for (const v of this.viewers) if (who(v)) v.socket.close(4001, 'Signed out')
  }

  /** The ids of the handlers who are here now. */
  present() {
    return [...new Set([...this.viewers].flatMap((v) => v.handler ?? []))]
  }

  /** What the world looks like, or looked like less than a second ago. */
  now() {
    return (this.latest ??= this.app.views.snapshot())
  }

  async accountOf(handler: string): Promise<Account> {
    const { office, memberships } = this.app

    return { permissions: await office.allowed(handler), membership: memberships.of(handler) }
  }

  /** Lets a handler know, wherever they're signed in, that their plan or role has changed. */
  async accountChanged(handler: string) {
    const here = [...this.viewers].filter((v) => v.handler === handler)

    if (!here.length) return

    const account = await this.accountOf(handler)

    for (const v of here) this.send(v, { t: 'account', account })
  }

  /** Lets a handler know, wherever they're signed in, and tells them if someone has just said yes. */
  async tiesChanged(handler: string, fellow: string | null) {
    const { fellows } = this.app
    const [requests, known] = await Promise.all([fellows.requests(handler), fellows.idsOf(handler)])
    const name = fellow && (await fellows.view(handler, fellow))?.name
    const news = name ? `${name} said yes. You’re ${FELLOW_WORDS.many} now.` : null

    for (const v of this.viewers) {
      if (v.handler !== handler) continue

      v.fellows = known
      this.send(v, { t: 'ties', requests, news })
      this.sendOpen(v)
      await this.sendWatcher(v)
    }
  }

  sendOpen(v: Viewer) {
    const { game, views } = this.app
    const p = v.open ? game.w.people[v.open] : undefined

    if (p && v.handler) this.send(v, { t: 'person', person: views.detail(p, v.handler, v.fellows) })
  }

  async sendWatcher(v: Viewer) {
    const { game, fellows } = this.app
    const of = v.open
    const theirs = of ? game.w.people[of]?.handler : undefined

    if (!of || !v.handler || !theirs || theirs === v.handler) return

    const watcher = await fellows.view(v.handler, theirs)

    if (watcher && v.open === of) this.send(v, { t: 'watcher', of, watcher })
  }

  sendIndoors(v: Viewer) {
    if (v.peek.length && v.handler)
      this.send(v, { t: 'indoors', homes: this.app.views.indoors(v.handler, v.peek, v.fellows) })
  }

  /** Tells everyone watching what has changed in the last second. */
  pulse() {
    if (!this.viewers.size) return

    const { game, views } = this.app
    const now = (this.latest = views.snapshot())

    for (const v of this.viewers) {
      v.tokens = Math.min(BURST, v.tokens + REFILL)
      if (!v.handler) continue

      const events = game.w.events.filter((e) => e.id > v.lastEvent)

      v.lastEvent = events.at(-1)?.id ?? v.lastEvent
      this.send(v, { t: 'pulse', ...views.seenBy(v.handler, now, v.look, v.open, v.fellows), events: views.story(events, v.handler, v.fellows) })
      this.sendOpen(v)
      this.sendIndoors(v)
    }
  }

  dropSilent() {
    for (const v of this.viewers) {
      if (!v.alive) v.socket.terminate()
      v.alive = false
      if (v.socket.readyState === 1) v.socket.ping()
    }
  }
}
