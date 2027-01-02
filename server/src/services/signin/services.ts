import type { Service } from '@singularity/shared'
import type { ServiceConfig } from '../../config.ts'

const PATIENCE = 15_000

/** Who someone is, according to the place they signed in. */
export interface Stranger {
  service: Service
  /** Their id there, which never changes. */
  subject: string
  name: string
  /** Only set when that place has checked the address is theirs. */
  email: string | null
}

type Json = Record<string, unknown>

const text = (x: unknown) => (typeof x === 'string' ? x : '')

/** Somewhere else people can sign in, using OAuth 2.0 with PKCE. */
abstract class OAuthService {
  protected abstract readonly authorize: string
  protected abstract readonly token: string
  protected abstract readonly profile: string
  protected abstract readonly scope: string
  private readonly cfg: ServiceConfig

  constructor(cfg: ServiceConfig) {
    this.cfg = cfg
  }

  address(back: string, state: string, challenge: string): string {
    const url = new URL(this.authorize)

    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.cfg.id,
      redirect_uri: back,
      scope: this.scope,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString()

    return url.href
  }

  async meet(code: string, back: string, verifier: string): Promise<Stranger> {
    const { access_token } = await this.ask(this.token, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: back,
        code_verifier: verifier,
        client_id: this.cfg.id,
        client_secret: this.cfg.secret,
      }),
    })

    const stranger = this.read(
      await this.ask(this.profile, { headers: { authorization: `Bearer ${text(access_token)}` } }),
    )

    if (!stranger.subject) throw new Error(`${stranger.service} didn’t say who this is.`)

    return stranger
  }

  protected abstract read(profile: Json): Stranger

  private async ask(url: string, init: RequestInit): Promise<Json> {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(PATIENCE) })
    const body = (await response.json().catch(() => null)) as Json | null

    if (!response.ok || !body)
      throw new Error(`${new URL(url).host} answered ${response.status}: ${text(body?.error) || 'no reason'}`)

    return body
  }
}

class Google extends OAuthService {
  protected readonly authorize = 'https://accounts.google.com/o/oauth2/v2/auth'
  protected readonly token = 'https://oauth2.googleapis.com/token'
  protected readonly profile = 'https://openidconnect.googleapis.com/v1/userinfo'
  protected readonly scope = 'openid email profile'

  protected read(profile: Json): Stranger {
    const email = text(profile.email).toLowerCase()
    const verified = profile.email_verified === true || profile.email_verified === 'true'

    return {
      service: 'google',
      subject: text(profile.sub),
      name: text(profile.given_name) || text(profile.name),
      email: verified && email ? email : null,
    }
  }
}

class Kweela extends OAuthService {
  protected readonly authorize = 'https://kweela.com/oauth/authorize'
  protected readonly token: string
  protected readonly profile: string
  protected readonly scope: string

  constructor(cfg: ServiceConfig, api: string, askEmail: boolean) {
    super(cfg)
    this.scope = askEmail ? 'profile:read email:read' : 'profile:read'
    this.token = `${api}/api/v1/oauth/token`
    this.profile = `${api}/api/v1/me`
  }

  protected read({ data }: Json): Stranger {
    const person = (data ?? {}) as Json

    return {
      service: 'kweela',
      subject: text(person.id),
      name: text(person.username),
      email: text(person.email).toLowerCase() || null,
    }
  }
}

export type Services = Partial<Record<Service, OAuthService>>

export const openServices = (cfg: {
  google: ServiceConfig | null
  kweela: ServiceConfig | null
  kweelaApi: string
  kweelaEmail: boolean
}): Services => ({
  ...(cfg.google ? { google: new Google(cfg.google) } : {}),
  ...(cfg.kweela ? { kweela: new Kweela(cfg.kweela, cfg.kweelaApi, cfg.kweelaEmail) } : {}),
})
