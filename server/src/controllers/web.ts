import type { IncomingMessage, ServerResponse } from 'node:http'
import type { App } from '../http/app.ts'
import type { Room } from '../http/room.ts'
import { Sorry } from '../sorry.ts'

/** The largest message Flutterwave can send us. */
const MOST_NEWS = 512 * 1024

/** Answers ordinary web requests: pictures, sign-ins from elsewhere, news from Flutterwave, and /health. */
export class WebController {
  /** The world, once it's running. */
  private readonly world: () => { app: App; room: Room } | null

  constructor(world: () => { app: App; room: Room } | null) {
    this.world = world
  }

  answer(req: IncomingMessage, res: ServerResponse) {
    const [path, query] = (req.url ?? '').split('?')
    const service = req.method === 'GET' ? /^\/auth\/([a-z]+)\/callback$/.exec(path!)?.[1] : undefined
    const picture = req.method === 'GET' ? /^\/pictures\/([0-9a-f-]{36})$/.exec(path!)?.[1] : undefined

    if (req.method === 'POST' && path === '/flutterwave/webhook') void this.hearFlutterwave(req, res)
    else if (picture) void this.showPicture(picture, res)
    else if (service) void this.comeBack(service, new URLSearchParams(query), res)
    else this.health(req, res)
  }

  /** Sends a handler's picture. A new picture gets a new address. */
  private async showPicture(id: string, res: ServerResponse) {
    try {
      const jpeg = (await this.world()?.app.profiles.picture(id)) ?? null

      res.writeHead(jpeg ? 200 : 404, {
        'content-type': jpeg ? 'image/jpeg' : 'text/plain',
        'cache-control': jpeg ? 'private, max-age=86400' : 'no-store',
        'cross-origin-resource-policy': 'cross-origin',
        'x-content-type-options': 'nosniff',
      })
      res.end(jpeg ?? undefined)
    } catch (e) {
      console.error(e)
      res.writeHead(503).end()
    }
  }

  /** Meets someone's browser on its way back from signing in somewhere else. */
  private async comeBack(service: string, query: URLSearchParams, res: ServerResponse) {
    const to = (await this.world()?.app.accounts.back(service, query)) ?? null

    res.writeHead(to ? 302 : 400, {
      ...(to ? { location: to } : {}),
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    })
    res.end(to ? '' : 'That sign-in has run out. Go back to the game and try again.')
  }

  /** Takes in news from Flutterwave. Anything but a 200 gets it sent again later. */
  private async hearFlutterwave(req: IncomingMessage, res: ServerResponse) {
    const answer = (status: number) => res.writeHead(status, { 'content-type': 'text/plain' }).end()

    const world = this.world()

    if (!world) return answer(503)

    try {
      const body = await this.bodyOf(req)
      const signatures = {
        hash: String(req.headers['verif-hash'] ?? ''),
        signature: String(req.headers['flutterwave-signature'] ?? ''),
        relay: String(req.headers['x-relay-signature'] ?? ''),
      }
      const handler = await world.app.cashier.hear(signatures, body)

      answer(200)
      if (handler) await world.room.accountChanged(handler)
    } catch (e) {
      if (!(e instanceof Sorry)) console.error(e)
      if (!res.headersSent) answer(e instanceof Sorry ? 401 : 503)
    }
  }

  private async bodyOf(req: IncomingMessage) {
    const parts: Buffer[] = []
    let size = 0

    for await (const part of req as AsyncIterable<Buffer>) {
      size += part.length
      if (size > MOST_NEWS) throw new Sorry('Too long.')

      parts.push(part)
    }

    return Buffer.concat(parts).toString('utf8')
  }

  private health(req: IncomingMessage, res: ServerResponse) {
    const path = req.url?.split('?')[0]
    const ok = req.method === 'GET' && (path === '/health' || path === '/')
    const body = ok ? { ok, game: 'Kin Singularity', world: this.world() ? 'running' : 'waiting' } : { ok }

    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' })
    res.end(JSON.stringify(body))
  }
}
