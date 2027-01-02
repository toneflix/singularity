import { ADMIN_ROLE } from '@singularity/shared'
import { Accounts } from './models/accounts/accounts.ts'
import { openAccountStore, type AccountStore } from './models/accounts/accountstore.ts'
import { AiGateway } from './services/ai/ai.ts'
import { readConfig, type Config } from './config.ts'
import { Doorway } from './services/signin/doorway.ts'
import { Game } from './models/game/game.ts'
import { openMailer } from './services/mail/mailer.ts'
import { Memberships } from './models/payments/memberships.ts'
import { Plans } from './models/payments/plans.ts'
import { newCity } from './models/game/seed.ts'
import { GameServer } from './http/server.ts'
import { openServices } from './services/signin/services.ts'
import { openStore, type Store } from './models/game/store.ts'
import { City } from './models/game/world.ts'

const STEP = 250
const SAVE_EVERY = 15_000
const MOST_FAILED_SAVES = 5

/** Runs one world from start to finish: loads it, moves it on, saves it and stops cleanly. */
class Host {
  private readonly cfg: Config
  private readonly server: GameServer
  private readonly store: Store
  private readonly accounts: AccountStore
  private game: Game | null = null
  private timers: NodeJS.Timeout[] = []
  private saving: Promise<void> = Promise.resolve()
  private failedSaves = 0
  private stopping = false

  constructor(cfg: Config) {
    this.cfg = cfg
    this.server = new GameServer(cfg)
    this.store = openStore(cfg)
    this.accounts = openAccountStore(cfg)
  }

  async start() {
    await this.server.listen()
    console.log(`Kin Singularity is listening on port ${this.cfg.port}.`)

    await this.store.take()
    await this.accounts.open()

    const saved = await this.store.load()
    const city = saved ? new City(saved) : newCity(this.cfg.worldId)
    const plans = new Plans(this.accounts.plans)
    const memberships = new Memberships(plans, this.accounts.plans)
    const door = this.door()

    await plans.open()
    await memberships.refresh([...new Set(city.living().flatMap((p) => p.handler ?? []))])
    await this.appoint(door)

    this.game = new Game(city, this.cfg, new AiGateway(this.cfg), memberships)
    this.server.start(this.game, this.store, door, plans, memberships)
    this.describe()
    this.run(this.game)
  }

  async stop() {
    if (this.stopping) return

    this.stopping = true
    this.timers.forEach(clearInterval)
    this.server.close()

    try {
      await this.saving
      if (this.game) await this.store.save(this.game.city)
      await this.store.close()
      await this.accounts.close()
      console.log('Saved. Goodbye.')
      process.exit(0)
    } catch (e) {
      console.error('Could not save before stopping:', e)
      process.exit(1)
    }
  }

  private door() {
    const { accessCode, allowedOrigins, mail, publicUrl } = this.cfg

    return new Accounts(this.accounts, {
      accessCode,
      mailer: openMailer(mail),
      doorway: new Doorway(openServices(this.cfg), publicUrl, allowedOrigins),
    })
  }

  /** Makes the first admin, who can then give roles to everyone else. */
  private async appoint(door: Accounts) {
    const { firstAdmin } = this.cfg

    if (!firstAdmin) return

    const handler = await door.lookUp(firstAdmin)

    if (handler) await this.accounts.roles.setRole(handler.id, ADMIN_ROLE)
    console.log(
      handler
        ? `${handler.name} is an admin.`
        : 'FIRST_ADMIN doesn’t match any account yet. Create that account, then start the server again.',
    )
  }

  private describe() {
    const { databaseUrl, dataDir, flutterwave, full, mail, speed } = this.cfg

    if (!databaseUrl) console.log(`No DATABASE_URL, so the world is saved in the "${dataDir}" folder.`)
    console.log(
      full.provider === 'none'
        ? 'AI is off, so everyone follows simple rules.'
        : `Characters think with ${full.model}.`,
    )
    console.log(mail ? `Emails go through ${mail.provider}.` : 'Email is off, so people get recovery codes instead.')
    console.log(
      flutterwave
        ? `Flutterwave takes ${flutterwave.sandbox ? 'test payments only' : 'real payments'}.`
        : 'Payments are off.',
    )
    if (flutterwave && !flutterwave.webhookHash)
      console.log('FLUTTERWAVE_WEBHOOK_HASH is empty, so messages from Flutterwave are refused.')
    console.log(speed ? `The world runs at ${speed} times normal speed.` : 'The world is paused.')
  }

  private run(game: Game) {
    let last = performance.now()

    const step = () => {
      const now = performance.now()

      game.pass(now - last)
      last = now
    }

    this.timers = [
      setInterval(step, STEP),
      setInterval(() => (this.saving = this.saving.then(() => this.save(game))), SAVE_EVERY),
    ]
  }

  private async save(game: Game) {
    try {
      await this.store.save(game.city)
      this.failedSaves = 0
    } catch (e) {
      console.error('Could not save:', e)
      if (++this.failedSaves >= MOST_FAILED_SAVES) process.exit(1)
    }
  }
}

function settings() {
  try {
    return readConfig(process.env)
  } catch (e) {
    console.error(`Check your settings. ${(e as Error).message}`)
    process.exit(1)
  }
}

const host = new Host(settings())

process.on('SIGTERM', () => host.stop())
process.on('SIGINT', () => host.stop())

await host.start()
