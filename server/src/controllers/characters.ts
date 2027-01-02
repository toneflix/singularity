import { Controller, text, type Actions } from './controller.ts'

/** Looks after characters, and brings new ones into the world. */
export class CharacterController extends Controller {
  readonly actions: Actions<
    | 'whisper'
    | 'gift'
    | 'treat'
    | 'personality'
    | 'share'
    | 'undo'
    | 'claim'
    | 'create'
    | 'ask'
    | 'answer'
    | 'dismiss'
    | 'draft'
  > = {
    whisper: (v, handler, m) => this.room.done(v, m.t, this.app.game.whisper(handler, text(m.id), text(m.text))),

    gift: (v, handler, m) => this.room.done(v, m.t, this.app.game.gift(handler, text(m.id), Number(m.amount))),

    treat: (v, handler, m) => {
      this.room.done(v, m.t, this.app.game.treat(handler, text(m.id), text(m.vehicle)))
      this.room.send(v, { t: 'vehicles', vehicles: this.app.views.vehicles() })

      return this.room.pulse()
    },

    personality: (v, handler, m) => this.room.done(v, m.t, this.app.game.editPersonality(handler, text(m.id), text(m.markdown))),

    share: (v, handler, m) => this.room.done(v, m.t, this.app.game.share(handler, text(m.id), m.on === true)),

    undo: (v, handler, m) => this.room.done(v, m.t, this.app.game.undo(handler, text(m.id), Number(m.change))),

    claim: (v, handler, m) => {
      const message = this.app.game.claim(handler, text(m.id))

      this.room.done(v, m.t, message)

      return this.room.pulse()
    },

    create: (v, handler, m) => {
      const { born, message } = this.app.game.create(handler, m.life)

      if (born) {
        v.open = born.id
        this.room.send(v, { t: 'born', id: born.id, message })
      } else this.room.done(v, m.t, message)

      return this.room.pulse()
    },

    ask: (v, handler, m) => {
      this.room.done(v, m.t, this.app.game.ask(handler, text(m.mine), text(m.theirs), m.as))

      return this.room.pulse()
    },

    answer: (v, handler, m) => {
      try {
        this.room.done(v, m.t, this.app.game.asks.answer(handler, Number(m.id), m.yes === true))
      } finally {
        this.room.pulse()
      }
    },

    dismiss: (v, handler, m) => {
      const message = this.app.game.asks.dismiss(handler, Number(m.id))

      if (message) this.room.done(v, m.t, message)

      return this.room.pulse()
    },

    draft: (v, handler, m) => this.room.send(v, { t: 'draft', life: this.app.game.asks.draft(handler, Number(m.id)) }),
  }
}
