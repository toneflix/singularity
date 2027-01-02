import { createHash } from 'node:crypto'
import type { Service } from '@singularity/shared'
import { newToken, same } from '../../models/accounts/passwords.ts'
import type { Services, Stranger } from './services.ts'
import { Shelf } from '../../models/accounts/shelf.ts'
import { Sorry } from '../../sorry.ts'

const TIME_AWAY = 10 * 60_000
const TIME_TO_JOIN = 15 * 60_000
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

interface Trip {
  service: Service
  /** The website they left from and will go back to. */
  origin: string
  key: string
  verifier: string
}

interface Arrival {
  key: string
  stranger: Stranger
}

/** Sends people off to sign in somewhere else, and meets them when they come back. */
export class Doorway {
  private readonly services: Services
  private readonly home: string
  private readonly allowed: string[]
  private readonly trips = new Shelf<Trip>(TIME_AWAY)
  private readonly arrivals = new Shelf<Arrival>(TIME_TO_JOIN)

  constructor(services: Services, publicUrl: string, allowedOrigins: string[]) {
    this.services = services
    this.home = publicUrl
    this.allowed = allowedOrigins
  }

  get open() {
    return Object.keys(this.services) as Service[]
  }

  leave(name: unknown, origin: string): { url: string; key: string } {
    const service = this.open.find((s) => s === name)

    if (!service) throw new Sorry('This world doesn’t have that way in.')
    if (!this.allowed.includes(origin) && (this.allowed.length || !LOCAL.test(origin)))
      throw new Sorry('This website can’t use that way in.')

    const verifier = newToken()
    const key = newToken()
    const state = this.trips.put({ service, origin, key, verifier })
    const challenge = createHash('sha256').update(verifier).digest('base64url')

    return { url: this.services[service]!.address(this.backTo(service), state, challenge), key }
  }

  /** Returns where to send the browser next, or null if nobody was expected. */
  async back(name: string, query: URLSearchParams): Promise<string | null> {
    const trip = this.trips.take(query.get('state'))

    if (!trip || trip.service !== name) return null

    const code = query.get('code')

    if (!code) return `${trip.origin}/#sign-in=${query.get('error') === 'access_denied' ? 'cancelled' : 'failed'}`

    try {
      const stranger = await this.services[trip.service]!.meet(code, this.backTo(trip.service), trip.verifier)

      return `${trip.origin}/#arrive=${this.arrivals.put({ key: trip.key, stranger })}`
    } catch (e) {
      console.error('Could not finish a sign-in:', (e as Error).message)

      return `${trip.origin}/#sign-in=failed`
    }
  }

  /** Only the browser that left has the key. */
  meet(ticket: unknown, key: unknown): Stranger {
    const arrival = this.arrivals.look(ticket)

    if (!arrival || typeof key !== 'string' || !same(key, arrival.key))
      throw new Sorry('That took too long. Start again from the sign-in screen.')

    return arrival.stranger
  }

  done(ticket: unknown) {
    this.arrivals.take(ticket)
  }

  private backTo(service: Service) {
    return `${this.home}/auth/${service}/callback`
  }
}
