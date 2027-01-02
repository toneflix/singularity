import type { Viewer } from '../http/room.ts'
import { Controller, type Actions } from './controller.ts'

/** Profiles, Fellow Watchers and the leaderboard. */
export class HandlerController extends Controller {
  readonly actions: Actions<'fellows' | 'fellow' | 'tie' | 'leaders' | 'profile' | 'bio' | 'picture'> = {
    fellows: async (v, handler, m) => this.room.send(v, { t: 'fellows', page: await this.app.fellows.list(handler, m) }),

    fellow: async (v, handler, m) => this.room.send(v, { t: 'fellow', life: await this.app.fellows.life(handler, m.name, m.before) }),

    tie: async (v, handler, m) => {
      const { other, message, accepted } = await this.app.fellows.act(handler, m.name, m.act)

      this.room.done(v, m.t, message)

      await this.room.tiesChanged(handler, null)

      return this.room.tiesChanged(other, accepted ? handler : null)
    },

    leaders: async (v, handler, m) => this.room.send(v, { t: 'leaders', board: await this.app.leaderboard.page(handler, m.page) }),

    profile: async (v, handler, m) => this.room.send(v, { t: 'profile', profile: await this.app.profiles.view(handler, m.name, m.page) }),

    bio: async (v, handler, m) => {
      this.room.done(v, m.t, await this.app.profiles.setBio(handler, m.bio))

      return this.sendOwnProfile(v, handler)
    },

    picture: async (v, handler, m) => {
      this.room.done(v, m.t, await this.app.profiles.setPicture(handler, m.jpeg))

      return this.sendOwnProfile(v, handler)
    },
  }

  private async sendOwnProfile(v: Viewer, handler: string) {
    const { accounts, profiles } = this.app
    const name = (await accounts.namesOf([handler])).get(handler)

    this.room.send(v, { t: 'profile', profile: await profiles.view(handler, name, 0) })
  }
}
