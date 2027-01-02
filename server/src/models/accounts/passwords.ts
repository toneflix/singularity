import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const COST = { N: 2 ** 15, r: 8, p: 3 }
const LENGTH = 32

/** Letters and numbers that are hard to mix up when written by hand. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'

const derive = (password: string, salt: Buffer, { N, r, p }: typeof COST) =>
  new Promise<Buffer>((done, fail) => {
    const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r }

    scrypt(password.normalize('NFKC'), salt, LENGTH, options, (e, key) => (e ? fail(e) : done(key)))
  })

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt, COST)

  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$')
}

const NOBODY = `scrypt$${COST.N}$${COST.r}$${COST.p}$${randomBytes(16).toString('base64')}$${randomBytes(LENGTH).toString('base64')}`

/** Takes just as long when there's no such account, so names can't be found by timing. */
export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, N, r, p, salt, key] = (stored ?? NOBODY).split('$')
  const got = await derive(password, Buffer.from(salt!, 'base64'), { N: Number(N), r: Number(r), p: Number(p) })

  return timingSafeEqual(got, Buffer.from(key!, 'base64'))
}

/** For long random secrets only. Passwords need hashPassword. */
export const digest = (secret: string) => createHash('sha256').update(secret).digest('hex')

export const same = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))

export const newToken = () => randomBytes(32).toString('base64url')

/** Something like "K7QM-2XHD-9FRT-PW4C-B8NE". */
export const newRecoveryCode = () =>
  Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')).join(
    '-',
  )

export const plainRecoveryCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
