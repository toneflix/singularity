import type { Entry, FromClient } from '@singularity/shared'
import type { App } from '../http/app.ts'
import type { Room, Viewer } from '../http/room.ts'
import { AccountController } from './accounts.ts'
import { AdminController } from './admin.ts'
import { CharacterController } from './characters.ts'
import { CityController } from './city.ts'
import type { Actions } from './controller.ts'
import { HandlerController } from './handlers.ts'
import { PaymentController } from './payments.ts'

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

type Hello = Extract<FromClient, { t: 'hello' }>
type Signed = Exclude<FromClient, Entry | Hello>

/** Whether a message is about getting in, which needs nobody to be signed in yet. */
export const isEntry = (m: FromClient): m is Entry | Hello => m.t === 'hello' || Object.hasOwn(ENTRIES, m.t)

/** Takes each message to the controller that deals with it. */
export class Router {
  private readonly accounts: AccountController
  private readonly actions: Actions<Signed['t']>

  constructor(app: App, room: Room) {
    this.accounts = new AccountController(app, room)
    this.actions = {
      ...this.accounts.actions,
      ...new AdminController(app, room).actions,
      ...new CharacterController(app, room).actions,
      ...new CityController(app, room).actions,
      ...new HandlerController(app, room).actions,
      ...new PaymentController(app, room).actions,
    }
  }

  enter(v: Viewer, m: Entry | Hello, address: string) {
    return this.accounts.enter(v, m, address)
  }

  async handle<T extends Signed['t']>(v: Viewer, handler: string, m: Extract<Signed, { t: T }>) {
    if (!Object.hasOwn(this.actions, m.t)) return

    const act = this.actions[m.t as T] as (v: Viewer, handler: string, m: Signed) => unknown

    await act(v, handler, m)
  }
}
