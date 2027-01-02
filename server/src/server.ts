import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import {
  FELLOW_WORDS,
  PEEK_MAX,
  WHOLE_CITY,
  WHO_MAX,
  type Account,
  type AdminAsk,
  type Entry,
  type FromClient,
  type FromServer,
  type Gaze,
} from '@singularity/shared'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'
import type { Accounts } from './accounts.ts'
import type { Handler } from './accountstore.ts'
import { Cashier } from './cashier.ts'
import type { Config } from './config.ts'
import { Directory } from './directory.ts'
import { Fellows } from './fellows.ts'
import { Sorry, type Game } from './game.ts'
import { Leaderboard } from './leaderboard.ts'
import type { Memberships } from './memberships.ts'
import { Office } from './office.ts'
import { Flutterwave } from './flutterwave.ts'
import type { Plans } from './plans.ts'
import { Profiles } from './profiles.ts'
import { Roles } from './roles.ts'
import type { Store } from './store.ts'
import { Views } from './views.ts'

const MAX_MESSAGE = 16 * 1024
const MOST_VIEWERS = 200
const RECENT_EVENTS = 120
/** Messages someone can send in a burst, and how many they earn back each second. */
const BURST = 20
const REFILL = 4
/** Bytes that can wait for a slow connection before it misses a message. */
const MOST_WAITING = 1_000_000
/** How often to look up who's on which plan, in case another server has changed it, and who has to pay. */
const PLANS_EVERY = 60_000
/** The largest message Flutterwave can send us. */
const MOST_NEWS = 512 * 1024

const ENTRIES = {
  ways: true,
  offers: true,
  signup: true,
  confirm: true,
  signin: true,
  forgot: true,
  reset: true,
  recover: true,
  leave: true,
  arrive: true,
  join: true,
} satisfies Record<Entry['t'], true>

const isEntry = (m: FromClient): m is Entry => Object.hasOwn(ENTRIES, m.t)

interface Viewer {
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

interface Running {
  game: Game
  store: Store
  accounts: Accounts
  views: Views
  directory: Directory
  fellows: Fellows
  leaderboard: Leaderboard
  profiles: Profiles
  plans: Plans
  memberships: Memberships
  cashier: Cashier
  office: Office
}

/** Answers /health, and connects people to the world once it's running. */
export class GameServer {
  private readonly cfg: Config
  private readonly viewers = new Set<Viewer>()
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE })
  private readonly timers: NodeJS.Timeout[]
  private running: Running | null = null
  /** What the world looked like at the last pulse. */
  private latest: ReturnType<Views['snapshot']> | null = null
  readonly http = createServer((req, res) => this.request(req, res))

  constructor(cfg: Config) {
    this.cfg = cfg
    this.http.on('upgrade', (req, socket, head) => this.upgrade(req, socket, head))
    this.timers = [setInterval(() => this.pulse(), 1000), setInterval(() => this.dropSilent(), 30_000), setInterval(() => void this.lookUpPlans(), PLANS_EVERY)]
  }

  listen() {
    return new Promise<void>((done) => this.http.listen(this.cfg.port, done))
  }

  start(game: Game, store: Store, accounts: Accounts, plans: Plans, memberships: Memberships) {
    const views = new Views(game, this.cfg)
    const { stores } = accounts
    const { flutterwave } = this.cfg
    const cashier = new Cashier(plans, memberships, stores.plans, flutterwave && new Flutterwave(flutterwave), game.parcels)

    const leaderboard = new Leaderboard(game, accounts, stores.profiles)

    this.running = {
      game,
      store,
      accounts,
      views,
      directory: new Directory(game, views, accounts),
      fellows: new Fellows(game, store, accounts.fellows, stores.profiles),
      leaderboard,
      profiles: new Profiles({ game, views, leaderboard, ties: accounts.fellows, store: stores.profiles }),
      plans,
      memberships,
      cashier,
      office: new Office({ game, roles: new Roles(stores.roles), plans, memberships, cashier, stores }),
    }
  }

  close() {
    this.timers.forEach(clearInterval)

    for (const v of this.viewers) v.socket.close(1012, 'Restarting')

    this.http.close()
  }

  private request(req: IncomingMessage, res: ServerResponse) {
    const [path, query] = (req.url ?? '').split('?')
    const service = req.method === 'GET' ? /^\/auth\/([a-z]+)\/callback$/.exec(path!)?.[1] : undefined
    const picture = req.method === 'GET' ? /^\/pictures\/([0-9a-f-]{36})$/.exec(path!)?.[1] : undefined

    if (req.method === 'POST' && path === '/flutterwave/webhook') void this.hearFlutterwave(req, res)
    else if (picture) void this.showPicture(picture, res)
    else if (service) void this.comeBack(service, new URLSearchParams(query), res)
    else this.health(req, res)
  }

  /** Sends a handler's picture. A new picture gets a new address. */
  private async showPicture(id: string, res: ServerResponse) {
    try {
      const jpeg = (await this.running?.profiles.picture(id)) ?? null

      res.writeHead(jpeg ? 200 : 404, {
        'content-type': jpeg ? 'image/jpeg' : 'text/plain',
        'cache-control': jpeg ? 'private, max-age=86400' : 'no-store',
        'cross-origin-resource-policy': 'cross-origin',
        'x-content-type-options': 'nosniff',
      })
      res.end(jpeg ?? undefined)
    } catch (e) {
      console.error(e)
      res.writeHead(503).end()
    }
  }

  /** Meets someone's browser on its way back from signing in somewhere else. */
  private async comeBack(service: string, query: URLSearchParams, res: ServerResponse) {
    const to = (await this.running?.accounts.back(service, query)) ?? null

    res.writeHead(to ? 302 : 400, {
      ...(to ? { location: to } : {}),
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    })
    res.end(to ? '' : 'That sign-in has run out. Go back to the game and try again.')
  }

  /** Takes in news from Flutterwave. Anything but a 200 gets it sent again later. */
  private async hearFlutterwave(req: IncomingMessage, res: ServerResponse) {
    const answer = (status: number) => res.writeHead(status, { 'content-type': 'text/plain' }).end()

    if (!this.running) return answer(503)

    try {
      const body = await this.bodyOf(req)
      const signatures = {
        hash: String(req.headers['verif-hash'] ?? ''),
        signature: String(req.headers['flutterwave-signature'] ?? ''),
        relay: String(req.headers['x-relay-signature'] ?? ''),
      }
      const handler = await this.running.cashier.hear(signatures, body)

      answer(200)
      if (handler) await this.accountChanged(handler)
    } catch (e) {
      if (!(e instanceof Sorry)) console.error(e)
      if (!res.headersSent) answer(e instanceof Sorry ? 401 : 503)
    }
  }

  private async bodyOf(req: IncomingMessage) {
    const parts: Buffer[] = []
    let size = 0

    for await (const part of req as AsyncIterable<Buffer>) {
      size += part.length
      if (size > MOST_NEWS) throw new Sorry('Too long.')

      parts.push(part)
    }

    return Buffer.concat(parts).toString('utf8')
  }

  private health(req: IncomingMessage, res: ServerResponse) {
    const path = req.url?.split('?')[0]
    const ok = req.method === 'GET' && (path === '/health' || path === '/')
    const body = ok ? { ok, game: 'Kin Singularity', world: this.running ? 'running' : 'waiting' } : { ok }

    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' })
    res.end(JSON.stringify(body))
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const origin = req.headers.origin?.replace(/\/$/, '')
    const { allowedOrigins } = this.cfg

    if (allowedOrigins.length && (!origin || !allowedOrigins.includes(origin)))
      return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    if (!this.running || this.viewers.size >= MOST_VIEWERS)
      return socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n')

    this.sockets.handleUpgrade(req, socket, head, (ws) => this.welcome(ws, this.addressOf(req), origin ?? ''))
  }

  private addressOf(req: IncomingMessage) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '')
      .split(',')
      .at(-1)!
      .trim()

    return `${req.socket.remoteAddress}|${forwarded}`
  }

  private welcome(socket: WebSocket, address: string, origin: string) {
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
    const late = setTimeout(() => !v.handler && socket.close(4001, 'Not signed in'), 60_000)

    this.viewers.add(v)
    socket.on('pong', () => (v.alive = true))
    socket.on('error', () => socket.terminate())
    socket.on('message', (data, binary) => this.receive(v, address, data, binary))
    socket.on('close', () => {
      clearTimeout(late)
      this.viewers.delete(v)
    })
  }

  private receive(v: Viewer, address: string, data: RawData, binary: boolean) {
    if (binary || --v.tokens < 0) return v.socket.close(4008, 'Too fast')

    const m = this.read(data)

    if (!m) return v.socket.close(4000, 'Not understood')
    if (m.t === 'hello' || isEntry(m)) return void this.enter(v, m, address)
    if (!v.handler) return v.socket.close(4001, 'Not signed in')

    this.handle(v, v.handler, m).catch((e) => this.send(v, { t: 'sorry', what: m.t, message: this.explain(e) }))
  }

  private explain(e: unknown) {
    if (e instanceof Sorry) return e.message

    console.error(e)

    return 'Something went wrong on our side. Try again in a moment.'
  }

  /** Checks who someone is, one question at a time. */
  private async enter(v: Viewer, m: Entry | Extract<FromClient, { t: 'hello' }>, address: string) {
    if (v.handler || v.entering) return

    v.entering = true

    try {
      const { accounts, plans } = this.running!

      if (m.t === 'offers') return this.send(v, { t: 'offers', plans: plans.offered })

      if (m.t === 'hello') {
        const handler = await accounts.resume(m.token)

        if (handler) await this.hello(v, handler, m.token)
        else this.send(v, { t: 'denied', reason: m.token ? 'You’ve been signed out. Sign in again to carry on.' : '' })

        return
      }

      const { answer, dismiss } = await accounts.enter(m, address, v.origin)

      if (dismiss) this.dismiss((x) => x.handler === dismiss)
      this.send(v, answer)
    } catch (e) {
      this.send(v, { t: 'denied', reason: this.explain(e) })
    } finally {
      v.entering = false
    }
  }

  private dismiss(who: (v: Viewer) => boolean) {
    for (const v of this.viewers) if (who(v)) v.socket.close(4001, 'Signed out')
  }

  private read(data: RawData): FromClient | null {
    try {
      const m = JSON.parse(String(data)) as FromClient | null

      return m && typeof m === 'object' && typeof m.t === 'string' ? m : null
    } catch {
      return null
    }
  }

  private send(v: Viewer, m: FromServer) {
    if (v.socket.readyState === 1 && v.socket.bufferedAmount < MOST_WAITING) v.socket.send(JSON.stringify(m))
  }

  private async hello(v: Viewer, handler: Handler, token: string) {
    const { game, views, accounts, fellows } = this.running!

    await this.running!.memberships.refresh([handler.id])

    const [requests, known, account] = await Promise.all([
      fellows.requests(handler.id),
      fellows.idsOf(handler.id),
      this.accountOf(handler.id),
    ])
    const events = views.story(game.w.events, handler.id, known).slice(-RECENT_EVENTS)

    game.greet(handler.id)
    v.handler = handler.id
    v.token = token
    v.fellows = known
    v.lastEvent = game.w.events.at(-1)?.id ?? 0
    this.send(v, {
      t: 'welcome',
      world: 'Saltmere',
      handler: handler.name,
      content: accounts.contentOf(handler),
      account,
      ...views.seenBy(handler.id, views.snapshot(), WHOLE_CITY, null, known),
      events,
      requests,
    })
  }

  private async handle(v: Viewer, handler: string, m: FromClient) {
    const { game, store, accounts } = this.running!
    const text = (x: unknown) => (typeof x === 'string' ? x : '')

    switch (m.t) {
      case 'open':
        v.open = Object.hasOwn(game.w.people, text(m.id)) ? text(m.id) : null

        this.sendOpen(v)

        return this.sendWatcher(v)
      case 'fellows':
        return this.send(v, { t: 'fellows', page: await this.running!.fellows.list(handler, m) })
      case 'fellow':
        return this.send(v, { t: 'fellow', life: await this.running!.fellows.life(handler, m.name, m.before) })
      case 'leaders':
        return this.send(v, { t: 'leaders', board: await this.running!.leaderboard.page(handler, m.page) })
      case 'profile':
        return this.send(v, { t: 'profile', profile: await this.running!.profiles.view(handler, m.name, m.page) })
      case 'bio':
        this.done(v, m.t, await this.running!.profiles.setBio(handler, m.bio))

        return this.sendOwnProfile(v, handler)
      case 'picture':
        this.done(v, m.t, await this.running!.profiles.setPicture(handler, m.jpeg))

        return this.sendOwnProfile(v, handler)
      case 'tie': {
        const { other, message, accepted } = await this.running!.fellows.act(handler, m.name, m.act)

        this.done(v, m.t, message)

        await this.tiesChanged(handler, null)

        return this.tiesChanged(other, accepted ? handler : null)
      }
      case 'people':
        return this.send(v, { t: 'people', page: await this.running!.directory.find(handler, m) })
      case 'look':
        v.look = this.lookFrom(m)

        return this.send(v, { t: 'view', crowd: this.running!.views.crowdFor(handler, this.now(), v.look, v.open, v.fellows) })
      case 'who': {
        const ids = Array.isArray(m.ids) ? m.ids.slice(0, WHO_MAX).map(text) : []
        const known = ids.flatMap((id) => (Object.hasOwn(game.w.people, id) ? game.w.people[id]! : []))

        return this.send(v, { t: 'who', people: known.map((p) => this.running!.views.glance(p, handler)) })
      }
      case 'homes':
        return this.send(v, { t: 'homes', homes: this.running!.views.homes() })
      case 'peek':
        v.peek = Array.isArray(m.homes) ? [...new Set(m.homes.slice(0, PEEK_MAX).map(text))] : []

        return this.sendIndoors(v)
      case 'vehicles':
        return this.send(v, { t: 'vehicles', vehicles: this.running!.views.vehicles() })
      case 'treat':
        this.done(v, m.t, game.treat(handler, text(m.id), text(m.vehicle)))
        this.send(v, { t: 'vehicles', vehicles: this.running!.views.vehicles() })

        return this.pulse()
      case 'story':
        return this.send(v, {
          t: 'older',
          events: await store.older(
            game.city,
            Number(m.before) || 0,
            this.running!.views.sight(handler, v.fellows),
          ),
        })
      case 'whisper':
        return this.done(v, m.t, game.whisper(handler, text(m.id), text(m.text)))
      case 'gift':
        return this.done(v, m.t, game.gift(handler, text(m.id), Number(m.amount)))
      case 'personality':
        return this.done(v, m.t, game.editPersonality(handler, text(m.id), text(m.markdown)))
      case 'claim': {
        const message = game.claim(handler, text(m.id))

        this.done(v, m.t, message)

        return this.pulse()
      }
      case 'methods':
        return this.sendMethods(v, handler)
      case 'connect':
        this.done(v, m.t, await accounts.connect(handler, m.ticket, m.key))

        return this.sendMethods(v, handler)
      case 'disconnect':
        this.done(v, m.t, await accounts.disconnect(handler, m.service))

        return this.sendMethods(v, handler)
      case 'content': {
        const content = await accounts.setContent(handler, m.content)

        for (const x of this.viewers) if (x.handler === handler) this.send(x, { t: 'content', content })

        return
      }
      case 'signout':
        await accounts.signOut(v.token)

        return this.dismiss((x) => x.token === v.token)
      case 'create': {
        const { born, message } = game.create(handler, m.life)

        if (born) {
          v.open = born.id
          this.send(v, { t: 'born', id: born.id, message })
        } else this.done(v, m.t, message)

        return this.pulse()
      }
      case 'ask':
        this.done(v, m.t, game.ask(handler, text(m.mine), text(m.theirs), m.as))

        return this.pulse()
      case 'answer':
        try {
          this.done(v, m.t, game.asks.answer(handler, Number(m.id), m.yes === true))
        } finally {
          this.pulse()
        }

        return
      case 'dismiss': {
        const message = game.asks.dismiss(handler, Number(m.id))

        if (message) this.done(v, m.t, message)

        return this.pulse()
      }
      case 'draft':
        return this.send(v, { t: 'draft', life: game.asks.draft(handler, Number(m.id)) })
      case 'share':
        return this.done(v, m.t, game.share(handler, text(m.id), m.on === true))
      case 'undo':
        return this.done(v, m.t, game.undo(handler, text(m.id), Number(m.change)))
      case 'plans':
        return this.send(v, {
          t: 'shop',
          shop: { ...this.running!.cashier.shop(handler), email: await accounts.emailOf(handler) },
        })
      case 'buy':
        return this.send(v, {
          t: 'checkout',
          checkout: await this.running!.cashier.buy(
            handler,
            m.plan,
            m.cycles,
            (await accounts.emailOf(handler)) ?? accounts.readEmail(m.email),
          ),
        })
      case 'order':
        return this.send(v, {
          t: 'checkout',
          checkout: await this.running!.cashier.sell(
            handler,
            game.order(handler, text(m.person), text(m.bundle)),
            (await accounts.emailOf(handler)) ?? accounts.readEmail(m.email),
          ),
        })
      case 'switch': {
        const { cashier } = this.running!

        if (m.sure !== true) return this.send(v, { t: 'quote', quote: await cashier.quote(handler, m.plan, m.cycles) })

        return this.send(v, { t: 'checkout', checkout: await cashier.switch(handler, m.plan, m.cycles) })
      }
      case 'renew':
        this.done(v, m.t, await this.running!.cashier.renew(handler, m.on === true))

        return this.accountChanged(handler)
      case 'card':
        return this.send(v, { t: 'checkout', checkout: await this.running!.cashier.changeCard(handler) })
      case 'paid':
        if (await this.running!.cashier.look(text(m.reference), handler)) await this.accountChanged(handler)

        return
      case 'admin':
        return this.administer(v, handler, m.ask)
    }
  }

  private async administer(v: Viewer, handler: string, ask: AdminAsk) {
    const { answer, message, changed, everyone, dismiss } = await this.running!.office.answer(handler, ask)

    this.send(v, { t: 'admin', answer })
    if (message) this.done(v, 'admin', message)
    if (dismiss) this.dismiss((x) => x.handler === dismiss)

    const affected = everyone ? this.present() : changed ? [changed] : []

    for (const id of affected) await this.accountChanged(id)
  }

  private async accountOf(handler: string): Promise<Account> {
    const { office, memberships } = this.running!

    return { permissions: await office.allowed(handler), membership: memberships.of(handler) }
  }

  /** Lets a handler know, wherever they're signed in, that their plan or role has changed. */
  private async accountChanged(handler: string) {
    const here = [...this.viewers].filter((v) => v.handler === handler)

    if (!here.length) return

    const account = await this.accountOf(handler)

    for (const v of here) this.send(v, { t: 'account', account })
  }

  /** The ids of the handlers who are here now. */
  private present() {
    return [...new Set([...this.viewers].flatMap((v) => v.handler ?? []))]
  }

  private async lookUpPlans() {
    if (!this.running) return

    const { game, plans, memberships, cashier } = this.running
    const watching = game.city.living().flatMap((p) => p.handler ?? [])

    try {
      await plans.refresh()
      for (const id of await cashier.collect()) await this.accountChanged(id)
      await memberships.tidy([...new Set([...watching, ...this.present()])])
    } catch (e) {
      console.error('Could not look up plans:', e)
    }
  }

  /** What the world looks like, or looked like less than a second ago. */
  private now() {
    return (this.latest ??= this.running!.views.snapshot())
  }

  private lookFrom({ x, z, far, find }: Partial<Gaze>): Gaze {
    const number = (n: unknown, otherwise: number) => (typeof n === 'number' && Number.isFinite(n) ? n : otherwise)

    return {
      x: number(x, WHOLE_CITY.x),
      z: number(z, WHOLE_CITY.z),
      far: Math.min(WHOLE_CITY.far, Math.max(0, number(far, WHOLE_CITY.far))),
      find: typeof find === 'string' ? find : null,
    }
  }

  private async sendOwnProfile(v: Viewer, handler: string) {
    const { accounts, profiles } = this.running!
    const name = (await accounts.namesOf([handler])).get(handler)

    this.send(v, { t: 'profile', profile: await profiles.view(handler, name, 0) })
  }

  private async sendMethods(v: Viewer, handler: string) {
    this.send(v, { t: 'methods', methods: await this.running!.accounts.methods(handler) })
  }

  /** Lets a handler know, wherever they're signed in, and tells them if someone has just said yes. */
  private async tiesChanged(handler: string, fellow: string | null) {
    const { fellows } = this.running!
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

  private async sendWatcher(v: Viewer) {
    const { game, fellows } = this.running!
    const of = v.open
    const theirs = of ? game.w.people[of]?.handler : undefined

    if (!of || !v.handler || !theirs || theirs === v.handler) return

    const watcher = await fellows.view(v.handler, theirs)

    if (watcher && v.open === of) this.send(v, { t: 'watcher', of, watcher })
  }

  private done(v: Viewer, what: FromClient['t'], message: string) {
    this.send(v, { t: 'done', what, message })
    this.sendOpen(v)
  }

  private sendOpen(v: Viewer) {
    const { game, views } = this.running!
    const p = v.open ? game.w.people[v.open] : undefined

    if (p && v.handler) this.send(v, { t: 'person', person: views.detail(p, v.handler, v.fellows) })
  }

  private sendIndoors(v: Viewer) {
    if (v.peek.length && v.handler)
      this.send(v, { t: 'indoors', homes: this.running!.views.indoors(v.handler, v.peek, v.fellows) })
  }

  /** Tells everyone watching what has changed in the last second. */
  private pulse() {
    if (!this.running || !this.viewers.size) return

    const { game, views } = this.running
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

  private dropSilent() {
    for (const v of this.viewers) {
      if (!v.alive) v.socket.terminate()
      v.alive = false
      if (v.socket.readyState === 1) v.socket.ping()
    }
  }
}
