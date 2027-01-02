export type ProviderName = 'none' | 'cloudflare' | 'claude'
export interface MindConfig {
  provider: ProviderName
  model: string
}

export type MailConfig = { from: string } & (
  | { provider: 'smtp'; host: string; port: number; user: string; password: string }
  | { provider: 'resend'; key: string }
  | { provider: 'sendpulse'; key: string; clientId: string; clientSecret: string }
)

/** The app we've registered with somewhere else people sign in. */
export interface ServiceConfig {
  id: string
  secret: string
}

/** Flutterwave takes the payments. */
export interface FlutterwaveConfig {
  /** Opens checkouts. Anyone can see it. */
  publicKey: string
  secretKey: string
  /** Signs Flutterwave's messages, or empty to refuse them all. */
  webhookHash: string
  /** Test payments only. */
  sandbox: boolean
  /** Signs what the payment relay passes on, or null when Flutterwave's messages come straight to us. */
  relaySecret: string | null
}

export interface Config {
  port: number
  worldId: string
  speed: number
  /** The year the world began in. */
  baseYear: number
  smartNpcLimit: number
  characterLimit: number
  accessCode: string
  allowedOrigins: string[]
  databaseUrl: string
  dataDir: string
  basic: MindConfig
  full: MindConfig
  reflection: MindConfig
  dailyNeurons: number
  dailyCalls: number
  cloudflare: { accountId: string; token: string }
  anthropicKey: string
  mail: MailConfig | null
  /** Where the server itself can be reached, for people coming back from signing in somewhere else. */
  publicUrl: string
  google: ServiceConfig | null
  kweela: ServiceConfig | null
  kweelaApi: string
  /** Whether to ask Kweela for people's email addresses. */
  kweelaEmail: boolean
  flutterwave: FlutterwaveConfig | null
  /** The name or email address of the handler who becomes an admin when the server starts. */
  firstAdmin: string
}

export const FREE_MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const MAX_SPEED = 120
export const BASE_YEAR = 2027

type Env = Record<string, string | undefined>

function number(env: Env, key: string, fallback: number, min: number, max: number) {
  const raw = env[key]?.trim()

  if (!raw) return fallback

  const n = Number(raw)

  if (!Number.isFinite(n) || n < min || n > max)
    throw new Error(`${key} must be a number from ${min} to ${max}. It is "${raw}".`)

  return n
}

function whole(...args: Parameters<typeof number>) {
  const n = number(...args)

  if (!Number.isInteger(n)) throw new Error(`${args[1]} must be a whole number. It is "${n}".`)

  return n
}

function readMail(env: Env): MailConfig | null {
  const get = (key: string) => env[key]?.trim() ?? ''

  const need = (key: string) => {
    if (!get(key)) throw new Error(`MAIL_PROVIDER is ${provider}, so ${key} is needed too.`)

    return get(key)
  }

  const provider = get('MAIL_PROVIDER') || 'none'

  switch (provider) {
    case 'none':
      return null
    case 'smtp': {
      const user = get('SMTP_USER')

      return {
        provider,
        from: need('MAIL_FROM'),
        host: need('SMTP_HOST'),
        port: number(env, 'SMTP_PORT', 587, 1, 65535),
        user,
        password: user ? need('SMTP_PASSWORD') : '',
      }
    }
    case 'resend':
      return { provider, from: need('MAIL_FROM'), key: need('RESEND_API_KEY') }
    case 'sendpulse': {
      const key = get('SENDPULSE_API_KEY')

      return {
        provider,
        from: need('MAIL_FROM'),
        key,
        clientId: key ? '' : need('SENDPULSE_CLIENT_ID'),
        clientSecret: key ? '' : need('SENDPULSE_CLIENT_SECRET'),
      }
    }
    default:
      throw new Error(`MAIL_PROVIDER must be none, smtp, resend or sendpulse. It is "${provider}".`)
  }
}

function readService(env: Env, prefix: string): ServiceConfig | null {
  const id = env[`${prefix}_CLIENT_ID`]?.trim() ?? ''
  const secret = env[`${prefix}_CLIENT_SECRET`]?.trim() ?? ''

  if (!id !== !secret) throw new Error(`Set both ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET, or neither.`)

  return id ? { id, secret } : null
}

function readFlutterwave(env: Env): FlutterwaveConfig | null {
  const publicKey = env.FLUTTERWAVE_PUBLIC_KEY?.trim() ?? ''
  const secretKey = env.FLUTTERWAVE_SECRET_KEY?.trim() ?? ''
  const sandbox = secretKey.startsWith('FLWSECK_TEST-')

  if (!publicKey && !secretKey) return null
  if (!/^FLWSECK(_TEST)?-/.test(secretKey))
    throw new Error('FLUTTERWAVE_SECRET_KEY must start with FLWSECK_TEST- or FLWSECK-.')
  if (!publicKey.startsWith(sandbox ? 'FLWPUBK_TEST-' : 'FLWPUBK-'))
    throw new Error('FLUTTERWAVE_PUBLIC_KEY must start with FLWPUBK_TEST- or FLWPUBK-, and be for the same mode as the secret key.')

  return {
    publicKey,
    secretKey,
    webhookHash: env.FLUTTERWAVE_WEBHOOK_HASH?.trim() ?? '',
    sandbox,
    relaySecret: env.PAYMENT_RELAY_SECRET?.trim() || null,
  }
}

function readUrl(env: Env, key: string, fallback: string) {
  const raw = env[key]?.trim() || fallback

  if (!/^https?:\/\/[^\s/]+\/?$/.test(raw))
    throw new Error(`${key} must be an address such as https://your-server.up.railway.app. It is "${raw}".`)

  return raw.replace(/\/$/, '')
}

export function readConfig(env: Env): Config {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? ''
  const token = env.CLOUDFLARE_API_TOKEN?.trim() ?? ''
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim() ?? ''
  const allowPaid = env.AI_ALLOW_PAID?.trim() === 'true'

  const mind = (prefix: string, base?: MindConfig): MindConfig => {
    const provider = (env[`${prefix}_PROVIDER`]?.trim() ||
      base?.provider ||
      (accountId && token ? 'cloudflare' : 'none')) as ProviderName

    if (!['none', 'cloudflare', 'claude'].includes(provider))
      throw new Error(`${prefix}_PROVIDER must be none, cloudflare or claude. It is "${provider}".`)

    const model =
      env[`${prefix}_MODEL`]?.trim() ||
      (base?.provider === provider ? base.model : provider === 'cloudflare' ? FREE_MODEL : '')

    if (provider !== 'none' && !model) throw new Error(`Set ${prefix}_MODEL to choose the model for ${provider}.`)
    if (provider === 'cloudflare' && !(accountId && token))
      throw new Error(
        `${prefix}_PROVIDER is cloudflare, so CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed too.`,
      )
    if (provider === 'claude' && !anthropicKey)
      throw new Error(`${prefix}_PROVIDER is claude, so ANTHROPIC_API_KEY is needed too.`)
    if (provider === 'claude' && !allowPaid)
      throw new Error(
        'The Claude API costs money and has no free tier. Set AI_ALLOW_PAID=true if you really want to use it.',
      )

    return { provider, model }
  }

  const basic = mind('AI_BASIC')
  const full = mind('AI_FULL', basic)

  const port = number(env, 'PORT', 8787, 1, 65535)
  const railway = env.RAILWAY_PUBLIC_DOMAIN?.trim()

  const publicUrl = readUrl(env, 'PUBLIC_URL', railway ? `https://${railway}` : `http://localhost:${port}`)
  const config: Config = {
    port,
    worldId: env.WORLD_ID?.trim() || 'saltmere',
    speed: number(env, 'WORLD_SPEED', 1, 0, MAX_SPEED),
    baseYear: whole(env, 'WORLD_BASE_YEAR', BASE_YEAR, 1, 9999),
    smartNpcLimit: number(env, 'SMART_NPC_LIMIT', 0, 0, 1000),
    characterLimit: number(env, 'CHARACTER_LIMIT', 30, 0, 500),
    accessCode: env.ACCESS_CODE?.trim() ?? '',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean),
    databaseUrl: env.DATABASE_URL?.trim() ?? '',
    dataDir: env.DATA_DIR?.trim() || 'data',
    basic,
    full,
    reflection: mind('AI_REFLECTION', full),
    dailyNeurons: number(env, 'AI_DAILY_NEURONS', 9000, 0, 1e9),
    dailyCalls: number(env, 'AI_DAILY_CALLS', 1500, 0, 1e9),
    cloudflare: { accountId, token },
    anthropicKey,
    mail: readMail(env),
    publicUrl,
    google: readService(env, 'GOOGLE'),
    kweela: readService(env, 'KWEELA'),
    kweelaApi: readUrl(env, 'KWEELA_API_URL', 'https://staging.kweela.com'),
    kweelaEmail: env.KWEELA_ASK_EMAIL?.trim() !== 'false',
    flutterwave: readFlutterwave(env),
    firstAdmin: env.FIRST_ADMIN?.trim() ?? '',
  }

  if (env.NODE_ENV === 'production' && (config.google || config.kweela)) {
    if (!config.allowedOrigins.length)
      throw new Error(
        'Set ALLOWED_ORIGINS too, so people signing in with Google or Kweela only come back to your website.',
      )
    if (!env.PUBLIC_URL?.trim() && !railway)
      throw new Error('Set PUBLIC_URL to this server’s address, so Google and Kweela know where to send people back.')
  }

  if (env.NODE_ENV === 'production' && config.accessCode && config.accessCode.length < 8)
    throw new Error('Make ACCESS_CODE at least 8 characters, or leave it empty to let anyone sign up.')

  return config
}
