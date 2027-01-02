import type { Entry, EntryAnswer, FromClient, FromServer } from '@singularity/shared'
import { socketAddress } from './settings.ts'

const PATIENCE = 20_000
const ANSWERS: FromServer['t'][] = ['ways', 'offers', 'pass', 'sent', 'go', 'newcomer']

export type Answer = Exclude<EntryAnswer, { t: 'denied' }>

/** Asks a world one thing at the door, over a connection of its own. Fails with something a person can read. */
export function enter(server: string, entry: Entry): Promise<Answer> {
  const address = socketAddress(server)

  if (!address)
    return Promise.reject(
      new Error(server ? 'That address doesn’t look right.' : 'Type in the address of the world you’d like to visit.'),
    )

  return new Promise((done, fail) => {
    const ws = new WebSocket(address)
    const giveUp = () => {
      fail(new Error('We can’t reach this world right now. Try again in a moment.'))
      ws.close()
    }

    const late = setTimeout(giveUp, PATIENCE)

    ws.onopen = () => ws.send(JSON.stringify(entry satisfies FromClient))
    ws.onclose = giveUp

    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as FromServer

      clearTimeout(late)
      if (ANSWERS.includes(m.t)) done(m as Answer)
      else fail(new Error(m.t === 'denied' ? m.reason : 'This world speaks a different version of the game.'))
      ws.close()
    }
  })
}
