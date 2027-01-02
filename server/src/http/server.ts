import { createServer, type IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import type { FromClient } from '@singularity/shared'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'
import type { Config } from '../config.ts'
import { Router, isEntry } from '../controllers/router.ts'
import { WebController } from '../controllers/web.ts'
import type { Accounts } from '../models/accounts/accounts.ts'
import type { Game } from '../models/game/game.ts'
import type { Store } from '../models/game/store.ts'
import type { Memberships } from '../models/payments/memberships.ts'
import type { Plans } from '../models/payments/plans.ts'
import { explain } from '../sorry.ts'
import { App } from './app.ts'
import { Room, type Viewer } from './room.ts'

const MAX_MESSAGE = 16 * 1024
const MOST_VIEWERS = 200
/** How often to look up who's on which plan, in case another server has changed it, and who has to pay. */
const PLANS_EVERY = 60_000

interface Running {
  app: App
  room: Room
  router: Router
}

/** Takes in connections and web requests, and hands them to the controllers once the world is running. */
export class GameServer {
  private readonly cfg: Config
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE })
  private readonly timers: NodeJS.Timeout[]
  private readonly web = new WebController(() => this.running)
  private running: Running | null = null
  readonly http = createServer((req, res) => this.web.answer(req, res))

  constructor(cfg: Config) {
    this.cfg = cfg
    this.http.on('upgrade', (req, socket, head) => this.upgrade(req, socket, head))
    this.timers = [
      setInterval(() => this.running?.room.pulse(), 1000),
      setInterval(() => this.running?.room.dropSilent(), 30_000),
      setInterval(() => void this.lookUpPlans(), PLANS_EVERY),
    ]
  }

  listen() {
    return new Promise<void>((done) => this.http.listen(this.cfg.port, done))
  }

  start(game: Game, store: Store, accounts: Accounts, plans: Plans, memberships: Memberships) {
    const app = new App(this.cfg, game, store, accounts, plans, memberships)
    const room = new Room(app)

    this.running = { app, room, router: new Router(app, room) }
  }

  close() {
    this.timers.forEach(clearInterval)
    this.running?.room.close()
    this.http.close()
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const origin = req.headers.origin?.replace(/\/$/, '')
    const { allowedOrigins } = this.cfg

    if (allowedOrigins.length && (!origin || !allowedOrigins.includes(origin)))
      return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    if (!this.running || this.running.room.size >= MOST_VIEWERS)
      return socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n')

    const { running } = this

    this.sockets.handleUpgrade(req, socket, head, (ws) => this.welcome(running, ws, this.addressOf(req), origin ?? ''))
  }

  private addressOf(req: IncomingMessage) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '')
      .split(',')
      .at(-1)!
      .trim()

    return `${req.socket.remoteAddress}|${forwarded}`
  }

  private welcome({ room, router }: Running, socket: WebSocket, address: string, origin: string) {
    const v = room.add(socket, origin)
    const late = setTimeout(() => !v.handler && socket.close(4001, 'Not signed in'), 60_000)

    socket.on('pong', () => (v.alive = true))
    socket.on('error', () => socket.terminate())
    socket.on('message', (data, binary) => {
      const m = this.receive(v, data, binary)

      if (!m) return
      if (isEntry(m)) return void router.enter(v, m, address)
      if (!v.handler) return socket.close(4001, 'Not signed in')

      router.handle(v, v.handler, m).catch((e) => room.send(v, { t: 'sorry', what: m.t, message: explain(e) }))
    })
    socket.on('close', () => {
      clearTimeout(late)
      room.remove(v)
    })
  }

  /** Reads a message, or hangs up on whoever sent something too fast or too strange. */
  private receive(v: Viewer, data: RawData, binary: boolean) {
    if (binary || --v.tokens < 0) return void v.socket.close(4008, 'Too fast')

    const m = this.read(data)

    if (!m) v.socket.close(4000, 'Not understood')

    return m
  }

  private read(data: RawData): FromClient | null {
    try {
      const m = JSON.parse(String(data)) as FromClient | null

      return m && typeof m === 'object' && typeof m.t === 'string' ? m : null
    } catch {
      return null
    }
  }

  private async lookUpPlans() {
    if (!this.running) return

    const { app, room } = this.running
    const { game, plans, memberships, cashier } = app
    const watching = game.city.living().flatMap((p) => p.handler ?? [])

    try {
      await plans.refresh()
      for (const id of await cashier.collect()) await room.accountChanged(id)
      await memberships.tidy([...new Set([...watching, ...room.present()])])
    } catch (e) {
      console.error('Could not look up plans:', e)
    }
  }
}
