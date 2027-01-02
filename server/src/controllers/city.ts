import { PEEK_MAX, WHOLE_CITY, WHO_MAX, type Gaze } from '@singularity/shared'
import { Controller, text, type Actions } from './controller.ts'

/** Shows handlers around the city and its people. */
export class CityController extends Controller {
  readonly actions: Actions<'open' | 'look' | 'peek' | 'who' | 'people' | 'homes' | 'vehicles' | 'story'> = {
    open: (v, handler, m) => {
      v.open = Object.hasOwn(this.app.game.w.people, text(m.id)) ? text(m.id) : null

      this.room.sendOpen(v)

      return this.room.sendWatcher(v)
    },

    look: (v, handler, m) => {
      v.look = this.lookFrom(m)

      return this.room.send(v, { t: 'view', crowd: this.app.views.crowdFor(handler, this.room.now(), v.look, v.open, v.fellows) })
    },

    peek: (v, handler, m) => {
      v.peek = Array.isArray(m.homes) ? [...new Set(m.homes.slice(0, PEEK_MAX).map(text))] : []

      return this.room.sendIndoors(v)
    },

    who: (v, handler, m) => {
      const ids = Array.isArray(m.ids) ? m.ids.slice(0, WHO_MAX).map(text) : []
      const known = ids.flatMap((id) => (Object.hasOwn(this.app.game.w.people, id) ? this.app.game.w.people[id]! : []))

      return this.room.send(v, { t: 'who', people: known.map((p) => this.app.views.glance(p, handler)) })
    },

    people: async (v, handler, m) => this.room.send(v, { t: 'people', page: await this.app.directory.find(handler, m) }),

    homes: (v) => this.room.send(v, { t: 'homes', homes: this.app.views.homes() }),

    vehicles: (v) => this.room.send(v, { t: 'vehicles', vehicles: this.app.views.vehicles() }),

    story: async (v, handler, m) => this.room.send(v, {
      t: 'older',
      events: await this.app.store.older(
        this.app.game.city,
        Number(m.before) || 0,
        this.app.views.sight(handler, v.fellows),
      ),
    }),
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
}
