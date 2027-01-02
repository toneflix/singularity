import { randomUUID } from 'node:crypto'
import {
  EMAIL_MAX,
  HANDLER_NAME_MAX,
  HANDLER_NAME_MIN,
  PASSWORD_MAX,
  PASSWORD_MIN,
  SERVICES,
  START_CONTENT,
  readContent,
  type ContentSettings,
  type Entry,
  type EntryAnswer,
  type Methods,
  type Service,
} from '@singularity/shared'
import type { AccountStore, Handler, Identity } from './accountstore.ts'
import type { Doorway } from '../../services/signin/doorway.ts'
import { EmailCodes } from './emailcodes.ts'
import { Guard } from './guard.ts'
import { alreadyHereLetter, connectedLetter, resetLetter, welcomeLetter } from '../../services/mail/letters.ts'
import type { Mailer } from '../../services/mail/mailer.ts'
import { checkPassword, digest, hashPassword, newRecoveryCode, newToken, plainRecoveryCode, same } from './passwords.ts'
import type { Stranger } from '../../services/signin/services.ts'
import { Sorry } from '../../sorry.ts'

const SESSION_MS = 30 * 24 * 60 * 60_000
const TRIES_PER_ADDRESS = 10
const TRIES_PER_NAME = 30
const EMAILS_EACH = 3
const NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]*$/u
const EMAIL = /^[^\s@,;:<>"()[\]\\]+@[^\s@,;:<>"()[\]\\]+\.[^\s@,;:<>"()[\]\\.]{2,}$/

const text = (x: unknown) => (typeof x === 'string' ? x : '')

export const nameOf = (x: unknown) => text(x).slice(0, 300).normalize('NFKC').replace(/\s+/g, ' ').trim()

export const keyOf = (name: string) => name.toLowerCase()

type Ask<T extends Entry['t']> = Extract<Entry, { t: T }>

interface Entered {
  answer: EntryAnswer
  /** Set when everywhere else this handler is signed in has to close. */
  dismiss?: string
}

interface Options {
  accessCode?: string
  mailer?: Mailer | null
  doorway?: Doorway | null
}

/** Everyone who plays: who they are, and how they get in. */
export class Accounts {
  private readonly store: AccountStore
  private readonly code: string
  private readonly mailer: Mailer | null
  private readonly doorway: Doorway | null
  private readonly guard = new Guard()
  private readonly newcomers = new EmailCodes<Handler>()
  private readonly resets = new EmailCodes<Handler>()

  constructor(store: AccountStore, { accessCode = '', mailer = null, doorway = null }: Options = {}) {
    this.store = store
    this.code = accessCode
    this.mailer = mailer
    this.doorway = doorway
  }

  /** Answers someone at the door. Wrong guesses use up tries, and so does creating an account. */
  async enter(m: Exclude<Entry, { t: 'offers' }>, address: string, origin = ''): Promise<Entered> {
    if (m.t === 'ways') return { answer: this.ways() }

    const keys = [
      [`from ${address}`, TRIES_PER_ADDRESS],
      ...(m.t === 'signin' || m.t === 'recover' ? [[`for ${keyOf(nameOf(m.name))}`, TRIES_PER_NAME]] : []),
    ] as [string, number][]

    if (!keys.every(([key, most]) => this.guard.take(key, most)))
      throw new Sorry('That’s too many tries. Wait ten minutes and try again.')

    const entered = await this.answer(m, origin)

    if (m.t !== 'signup' && m.t !== 'join' && m.t !== 'forgot') for (const [key] of keys) this.guard.giveBack(key)

    return entered
  }

  /** Who a token belongs to, or null if it has run out. */
  async resume(token: unknown): Promise<Handler | null> {
    if (typeof token !== 'string' || token.length !== 43) return null

    const now = Date.now()

    const handler = await this.store.useSession(digest(token), now, now + SESSION_MS)

    this.checkWelcome(handler)

    return handler
  }

  signOut(token: string) {
    return this.store.dropSession(digest(token))
  }

  /** The address someone's account has, if any. */
  async emailOf(id: string) {
    return (await this.store.get(id))?.email ?? null
  }

  /** The ways someone can sign in to their account. */
  async methods(id: string): Promise<Methods> {
    const [handler, services] = await Promise.all([this.store.get(id), this.store.servicesOf(id)])

    return {
      email: handler?.email ?? null,
      password: !!handler?.password,
      services: services as Service[],
      offered: this.doorway?.open ?? [],
    }
  }

  /** The names of these handlers, by id. */
  namesOf(ids: string[]): Promise<Map<string, string>> {
    return this.store.namesOf(ids)
  }

  /** Who's connected to whom. */
  get fellows() {
    return this.store.fellows
  }

  /** Who may do what, who's on which plan, and what handlers say about themselves. */
  get stores() {
    return { roles: this.store.roles, plans: this.store.plans, profiles: this.store.profiles }
  }

  /** Finds someone by their handler name or email address. */
  lookUp(who: string): Promise<Handler | null> {
    const key = keyOf(nameOf(who))

    return key.includes('@') ? this.store.findByEmail(key) : this.store.find(key)
  }

  /** What a handler wants to see, or where everyone starts. */
  contentOf(handler: Handler): ContentSettings {
    return readContent(handler.content) ?? START_CONTENT
  }

  async setContent(id: string, wanted: unknown): Promise<ContentSettings> {
    const content = readContent(wanted)

    if (!content) throw new Sorry('That isn’t one of the choices.')

    await this.store.setContent(id, content)

    return content
  }

  /** Adds the place someone has just signed in to the account they're already using. */
  async connect(id: string, ticket: unknown, key: unknown): Promise<string> {
    const stranger = this.door.meet(ticket, key)
    const service = SERVICES[stranger.service]
    const owner = await this.store.findByIdentity(stranger)

    this.door.done(ticket)

    if (owner && owner.id !== id) throw new Sorry(`That ${service} account already belongs to another handler.`)
    if (!owner && (await this.store.servicesOf(id)).includes(stranger.service))
      throw new Sorry(`You’ve already connected a different ${service} account. Remove that one first.`)

    if (!owner) await this.store.link(id, stranger)
    if (stranger.email) await this.store.giveEmail(id, stranger.email)

    return `Done. You can sign in with ${service} now.`
  }

  async disconnect(id: string, service: unknown): Promise<string> {
    const { password, services } = await this.methods(id)
    const gone = services.find((s) => s === service)

    if (!gone) throw new Sorry('That isn’t connected to your account.')
    if (!password && services.length === 1)
      throw new Sorry('That’s your only way in. Add another one before you remove it.')

    await this.store.unlink(id, gone)

    return `Done. ${SERVICES[gone]} can’t sign in to your account any more.`
  }

  /** Where to send a browser that has signed in somewhere else. */
  async back(service: string, query: URLSearchParams) {
    return (await this.doorway?.back(service, query)) ?? null
  }

  private async answer(m: Exclude<Entry, { t: 'ways' | 'offers' }>, origin: string): Promise<Entered> {
    switch (m.t) {
      case 'signup':
        return this.signUp(m)
      case 'confirm':
        return this.confirm(m)
      case 'signin':
        return this.signIn(m)
      case 'forgot':
        return this.forgot(m)
      case 'reset':
        return this.reset(m)
      case 'recover':
        return this.recover(m)
      case 'leave':
        return { answer: { t: 'go', ...this.door.leave(m.service, origin) } }
      case 'arrive':
        return this.arrive(m)
      case 'join':
        return this.join(m)
    }
  }

  private ways(): EntryAnswer {
    return { t: 'ways', ways: { email: !!this.mailer, code: !!this.code, services: this.doorway?.open ?? [] } }
  }

  private get door() {
    if (!this.doorway) throw new Sorry('This world doesn’t have that way in.')

    return this.doorway
  }

  private async signUp(m: Ask<'signup'>): Promise<Entered> {
    this.checkNewcomer(m)

    const name = this.newName(m.name)
    const password = this.newPassword(m.password)
    const handler: Handler = { id: randomUUID(), name, key: keyOf(name), email: null, password: null, recovery: null }

    if (!this.mailer) {
      const recovery = newRecoveryCode()

      await this.add({
        ...handler,
        password: await hashPassword(password),
        recovery: digest(plainRecoveryCode(recovery)),
      })

      return this.letIn(handler, recovery)
    }

    const email = this.readEmail(m.email)

    if (await this.store.find(handler.key)) throw new Sorry('Someone already has that name. Try another one.')
    this.checkPost(email)

    const known = await this.store.findByEmail(email)
    const newcomer = { ...handler, email, password: await hashPassword(password) }
    const { ticket, digits } = this.newcomers.make(known ? null : newcomer)

    await this.mailer.send(email, known ? alreadyHereLetter(known.name) : welcomeLetter(name, digits))

    return { answer: { t: 'sent', ticket } }
  }

  private async confirm(m: Ask<'confirm'>): Promise<Entered> {
    const handler = this.newcomers.open(m.ticket, m.digits)

    await this.add(handler)
    this.newcomers.done(m.ticket)

    return this.letIn(handler)
  }

  private async signIn(m: Ask<'signin'>): Promise<Entered> {
    const handler = await this.lookUp(text(m.name))
    const right = await checkPassword(text(m.password).slice(0, PASSWORD_MAX), handler?.password)

    if (!handler || !right)
      throw new Sorry(
        this.mailer
          ? 'That doesn’t match any account. Check both and try again.'
          : 'That name and password don’t match.',
      )

    return this.letIn(handler)
  }

  /** Says the same thing whether or not the address has an account. */
  private async forgot(m: Ask<'forgot'>): Promise<Entered> {
    if (!this.mailer) throw new Sorry('This world can’t send emails. Use your recovery code instead.')

    const email = this.readEmail(m.email)

    this.checkPost(email)

    const handler = await this.store.findByEmail(email)
    const { ticket, digits } = this.resets.make(handler)

    if (handler) this.mailer.send(email, resetLetter(handler.name, digits)).catch(() => {})

    return { answer: { t: 'sent', ticket } }
  }

  private async reset(m: Ask<'reset'>): Promise<Entered> {
    const password = this.newPassword(m.password)
    const handler = this.resets.open(m.ticket, m.digits)

    this.resets.done(m.ticket)
    await this.store.setPassword(handler.id, await hashPassword(password))

    return { ...(await this.letIn(handler)), dismiss: handler.id }
  }

  private async recover(m: Ask<'recover'>): Promise<Entered> {
    const password = this.newPassword(m.password)
    const handler = await this.store.find(keyOf(nameOf(m.name)))
    const old = digest(plainRecoveryCode(text(m.recovery)))
    const recovery = newRecoveryCode()

    if (
      !handler ||
      handler.recovery !== old ||
      !(await this.store.replaceRecovery(
        handler.id,
        old,
        await hashPassword(password),
        digest(plainRecoveryCode(recovery)),
      ))
    )
      throw new Sorry('That name and recovery code don’t match.')

    return { ...(await this.letIn(handler, recovery)), dismiss: handler.id }
  }

  private async arrive(m: Ask<'arrive'>): Promise<Entered> {
    const stranger = this.door.meet(m.ticket, m.key)
    const known = await this.store.findByIdentity(stranger)
    const handler = known ?? (await this.linkByEmail(stranger))

    if (!handler) return { answer: { t: 'newcomer', service: stranger.service, name: this.suggest(stranger.name) } }

    this.door.done(m.ticket)
    if (known && !known.email && stranger.email) await this.store.giveEmail(known.id, stranger.email)

    return this.letIn(handler)
  }

  private async join(m: Ask<'join'>): Promise<Entered> {
    const stranger = this.door.meet(m.ticket, m.key)

    this.checkNewcomer(m)

    const name = this.newName(m.name)
    const handler: Handler = {
      id: randomUUID(),
      name,
      key: keyOf(name),
      email: stranger.email,
      password: null,
      recovery: null,
    }

    await this.add(handler, stranger)
    this.door.done(m.ticket)

    return this.letIn(handler)
  }

  /** Adds a new way in to the account that already has this address, and lets its owner know. */
  private async linkByEmail(stranger: Stranger) {
    const handler = stranger.email ? await this.store.findByEmail(stranger.email) : null

    if (!handler) return null

    await this.store.link(handler.id, stranger)
    this.mailer?.send(handler.email!, connectedLetter(handler.name, SERVICES[stranger.service])).catch(() => {})

    return handler
  }

  private async add(handler: Handler, identity?: Identity) {
    const taken = await this.store.add(handler, identity)

    if (taken === 'name') throw new Sorry('Someone already has that name. Try another one.')
    if (taken) throw new Sorry('You already have an account. Sign in instead.')
  }

  private checkNewcomer(m: { code: string; adult: boolean }) {
    if (this.code && !same(text(m.code).trim(), this.code)) throw new Sorry('That access code isn’t right.')
    if (m.adult !== true) throw new Sorry('You have to be 18 or older to play.')
  }

  private checkPost(email: string) {
    if (!this.guard.take(`to ${email}`, EMAILS_EACH))
      throw new Sorry('We’ve just sent a few emails to that address. Wait ten minutes before asking for another.')
  }

  private newName(typed: unknown) {
    const name = nameOf(typed)

    if (name.length < HANDLER_NAME_MIN || name.length > HANDLER_NAME_MAX || !NAME.test(name))
      throw new Sorry(
        `Pick a name with ${HANDLER_NAME_MIN} to ${HANDLER_NAME_MAX} letters or numbers. Spaces, dots and dashes are fine too.`,
      )

    return name
  }

  /** The start of a name from somewhere else, trimmed to what we allow. */
  private suggest(name: string) {
    const tidy = nameOf(name).replace(/[^\p{L}\p{M}\p{N} _.-]/gu, '')

    return [...tidy].slice(0, HANDLER_NAME_MAX).join('').trim()
  }

  /** Checks an address someone typed in. */
  readEmail(typed: unknown) {
    const email = text(typed).trim().toLowerCase()

    if (email.length > EMAIL_MAX || !EMAIL.test(email)) throw new Sorry('That email address doesn’t look right.')

    return email
  }

  private newPassword(typed: unknown) {
    const password = text(typed)

    if (password.length < PASSWORD_MIN) throw new Sorry(`Pick a password with at least ${PASSWORD_MIN} characters.`)
    if (password.length > PASSWORD_MAX) throw new Sorry(`Keep your password under ${PASSWORD_MAX} characters.`)

    return password
  }

  private checkWelcome(handler: Handler | null) {
    if (handler?.suspended) throw new Sorry('This account is suspended. Get in touch with whoever runs this world.')
  }

  private async letIn(handler: Handler, recovery: string | null = null): Promise<Entered> {
    this.checkWelcome(handler)

    const token = newToken()
    const now = Date.now()

    await this.store.addSession({ token: digest(token), handler: handler.id, expires: now + SESSION_MS }, now)

    return { answer: { t: 'pass', pass: { name: handler.name, token, recovery } } }
  }
}
