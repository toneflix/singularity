import type { FromClient } from '@singularity/shared'
import type { App } from '../http/app.ts'
import type { Room, Viewer } from '../http/room.ts'

type Message<T extends FromClient['t']> = Extract<FromClient, { t: T }>

/** What to do for each kind of message, given who sent it and the id of the handler they're signed in as. */
export type Actions<T extends FromClient['t']> = {
  [K in T]: (v: Viewer, handler: string, m: Message<K>) => unknown
}

export const text = (x: unknown) => (typeof x === 'string' ? x : '')

/** Answers handlers by asking the models and sending back what the views make of it. */
export abstract class Controller {
  protected readonly app: App
  protected readonly room: Room

  constructor(app: App, room: Room) {
    this.app = app
    this.room = room
  }
}
