import type { Config } from '../config.ts'
import type { Accounts } from '../models/accounts/accounts.ts'
import { Office } from '../models/admin/office.ts'
import { Roles } from '../models/admin/roles.ts'
import type { Game } from '../models/game/game.ts'
import type { Store } from '../models/game/store.ts'
import { Directory } from '../models/handlers/directory.ts'
import { Fellows } from '../models/handlers/fellows.ts'
import { Leaderboard } from '../models/handlers/leaderboard.ts'
import { Profiles } from '../models/handlers/profiles.ts'
import { Cashier } from '../models/payments/cashier.ts'
import type { Memberships } from '../models/payments/memberships.ts'
import type { Plans } from '../models/payments/plans.ts'
import { Flutterwave } from '../services/payments/flutterwave.ts'
import { Views } from '../views/views.ts'

/** Everything controllers work with while a world is running. */
export class App {
  readonly game: Game
  readonly store: Store
  readonly accounts: Accounts
  readonly plans: Plans
  readonly memberships: Memberships
  readonly views: Views
  readonly directory: Directory
  readonly fellows: Fellows
  readonly leaderboard: Leaderboard
  readonly profiles: Profiles
  readonly cashier: Cashier
  readonly office: Office

  constructor(cfg: Config, game: Game, store: Store, accounts: Accounts, plans: Plans, memberships: Memberships) {
    const { stores } = accounts
    const { flutterwave } = cfg

    this.game = game
    this.store = store
    this.accounts = accounts
    this.plans = plans
    this.memberships = memberships
    this.views = new Views(game, cfg)
    this.cashier = new Cashier(plans, memberships, stores.plans, flutterwave && new Flutterwave(flutterwave), game.parcels)
    this.leaderboard = new Leaderboard(game, accounts, stores.profiles)
    this.directory = new Directory(game, this.views, accounts)
    this.fellows = new Fellows(game, store, accounts.fellows, stores.profiles)
    this.profiles = new Profiles({
      game,
      views: this.views,
      leaderboard: this.leaderboard,
      ties: accounts.fellows,
      store: stores.profiles,
    })
    this.office = new Office({ game, roles: new Roles(stores.roles), plans, memberships, cashier: this.cashier, stores })
  }
}
