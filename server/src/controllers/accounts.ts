import { WHOLE_CITY, type Entry, type FromClient } from '@singularity/shared'
import type { Viewer } from '../http/room.ts'
import type { Handler } from '../models/accounts/accountstore.ts'
import { explain } from '../sorry.ts'
import { Controller, type Actions } from './controller.ts'

const RECENT_EVENTS = 120

/** Gets handlers in, and looks after how they sign in and what they want to see. */
export class AccountController extends Controller {
  readonly actions: Actions<'methods' | 'connect' | 'disconnect' | 'content' | 'signout'> = {
    methods: (v, handler) => this.sendMethods(v, handler),

    connect: async (v, handler, m) => {
      this.room.done(v, m.t, await this.app.accounts.connect(handler, m.ticket, m.key))

      return this.sendMethods(v, handler)
    },

    disconnect: async (v, handler, m) => {
      this.room.done(v, m.t, await this.app.accounts.disconnect(handler, m.service))

      return this.sendMethods(v, handler)
    },

    content: async (v, handler, m) => {
      const content = await this.app.accounts.setContent(handler, m.content)

      for (const x of this.room.of(handler)) this.room.send(x, { t: 'content', content })
    },

    signout: async (v) => {
      await this.app.accounts.signOut(v.token)

      return this.room.dismiss((x) => x.token === v.token)
    },
  }

  /** Checks who someone is, one question at a time. */
  async enter(v: Viewer, m: Entry | Extract<FromClient, { t: 'hello' }>, address: string) {
    if (v.handler || v.entering) return

    v.entering = true

    try {
      const { accounts, plans } = this.app

      if (m.t === 'offers') return this.room.send(v, { t: 'offers', plans: plans.offered })

      if (m.t === 'hello') {
        const handler = await accounts.resume(m.token)

        if (handler) await this.hello(v, handler, m.token)
        else this.room.send(v, { t: 'denied', reason: m.token ? 'You’ve been signed out. Sign in again to carry on.' : '' })

        return
      }

      const { answer, dismiss } = await accounts.enter(m, address, v.origin)

      if (dismiss) this.room.dismiss((x) => x.handler === dismiss)
      this.room.send(v, answer)
    } catch (e) {
      this.room.send(v, { t: 'denied', reason: explain(e) })
    } finally {
      v.entering = false
    }
  }

  private async hello(v: Viewer, handler: Handler, token: string) {
    const { game, views, accounts, fellows } = this.app

    await this.app.memberships.refresh([handler.id])

    const [requests, known, account] = await Promise.all([
      fellows.requests(handler.id),
      fellows.idsOf(handler.id),
      this.room.accountOf(handler.id),
    ])
    const events = views.story(game.w.events, handler.id, known).slice(-RECENT_EVENTS)

    game.greet(handler.id)
    v.handler = handler.id
    v.token = token
    v.fellows = known
    v.lastEvent = game.w.events.at(-1)?.id ?? 0
    this.room.send(v, {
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

  private async sendMethods(v: Viewer, handler: string) {
    this.room.send(v, { t: 'methods', methods: await this.app.accounts.methods(handler) })
  }
}
