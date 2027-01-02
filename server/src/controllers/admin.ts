import type { AdminAsk } from '@singularity/shared'
import type { Viewer } from '../http/room.ts'
import { Controller, type Actions } from './controller.ts'

/** Runs the admin area. */
export class AdminController extends Controller {
  readonly actions: Actions<'admin'> = {
    admin: (v, handler, m) => this.administer(v, handler, m.ask),
  }

  private async administer(v: Viewer, handler: string, ask: AdminAsk) {
    const { answer, message, changed, everyone, dismiss } = await this.app.office.answer(handler, ask)

    this.room.send(v, { t: 'admin', answer })
    if (message) this.room.done(v, 'admin', message)
    if (dismiss) this.room.dismiss((x) => x.handler === dismiss)

    const affected = everyone ? this.room.present() : changed ? [changed] : []

    for (const id of affected) await this.room.accountChanged(id)
  }
}
