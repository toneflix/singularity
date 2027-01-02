import { Controller, text, type Actions } from './controller.ts'

/** Sells plans and things from the shop. */
export class PaymentController extends Controller {
  readonly actions: Actions<'plans' | 'buy' | 'order' | 'switch' | 'renew' | 'card' | 'paid'> = {
    plans: async (v, handler) => this.room.send(v, {
      t: 'shop',
      shop: { ...this.app.cashier.shop(handler), email: await this.app.accounts.emailOf(handler) },
    }),

    buy: async (v, handler, m) => this.room.send(v, {
      t: 'checkout',
      checkout: await this.app.cashier.buy(
        handler,
        m.plan,
        m.cycles,
        (await this.app.accounts.emailOf(handler)) ?? this.app.accounts.readEmail(m.email),
      ),
    }),

    order: async (v, handler, m) => this.room.send(v, {
      t: 'checkout',
      checkout: await this.app.cashier.sell(
        handler,
        this.app.game.order(handler, text(m.person), text(m.bundle)),
        (await this.app.accounts.emailOf(handler)) ?? this.app.accounts.readEmail(m.email),
      ),
    }),

    switch: async (v, handler, m) => {
      const { cashier } = this.app

      if (m.sure !== true) return this.room.send(v, { t: 'quote', quote: await cashier.quote(handler, m.plan, m.cycles) })

      return this.room.send(v, { t: 'checkout', checkout: await cashier.switch(handler, m.plan, m.cycles) })
    },

    renew: async (v, handler, m) => {
      this.room.done(v, m.t, await this.app.cashier.renew(handler, m.on === true))

      return this.room.accountChanged(handler)
    },

    card: async (v, handler) => this.room.send(v, { t: 'checkout', checkout: await this.app.cashier.changeCard(handler) }),

    paid: async (v, handler, m) => {
      if (await this.app.cashier.look(text(m.reference), handler)) await this.room.accountChanged(handler)
    },
  }
}
