import { BIO_MAX, PICTURE_MAX, PICTURE_SIZE, PROFILE_PEOPLE, type HandlerProfile } from '@singularity/shared'
import { keyOf, nameOf } from '../accounts/accounts.ts'
import type { FellowStore } from './fellowstore.ts'
import type { Game } from '../game/game.ts'
import { sizeOfJpeg } from './jpeg.ts'
import type { Leaderboard } from './leaderboard.ts'
import type { ProfileStore } from './profilestore.ts'
import { Sorry } from '../../sorry.ts'
import type { Views } from '../../views/views.ts'

interface Parts {
  game: Game
  views: Views
  leaderboard: Leaderboard
  ties: FellowStore
  store: ProfileStore
}

/** What handlers say about themselves, and what everyone can see about them. */
export class Profiles {
  private readonly parts: Parts

  constructor(parts: Parts) {
    this.parts = parts
  }

  async view(me: string, name: unknown, asked: unknown): Promise<HandlerProfile> {
    const { game, views, leaderboard, ties, store } = this.parts
    const known = await ties.find(me, keyOf(nameOf(name)))

    if (!known) throw new Sorry('We can’t find a handler with that name.')

    const { bio, picture } = await store.get(known.id)
    const living = game.city.living().filter((p) => p.handler === known.id)
    const pages = Math.max(1, Math.ceil(living.length / PROFILE_PEOPLE))
    const page = Math.min(pages - 1, Math.max(0, Math.trunc(Number(asked)) || 0))

    return {
      name: known.name,
      yours: known.id === me,
      bio,
      picture,
      tie: known.tie,
      place: leaderboard.placeOf(known.id),
      living: living.length,
      people: living.slice(page * PROFILE_PEOPLE, (page + 1) * PROFILE_PEOPLE).map((p) => views.glance(p, me)),
      page,
      pages,
    }
  }

  async setBio(me: string, bio: unknown) {
    const text = nameOf(bio)

    if (text.length > BIO_MAX) throw new Sorry(`Keep it to ${BIO_MAX} characters.`)

    await this.parts.store.setBio(me, text)

    return 'We’ve saved your bio.'
  }

  /** Takes a picture in base64, or null to remove the one that's there. */
  async setPicture(me: string, sent: unknown) {
    if (sent === null) {
      await this.parts.store.setPicture(me, null)

      return 'We’ve removed your picture.'
    }

    const jpeg = Buffer.from(typeof sent === 'string' ? sent : '', 'base64')
    const size = sizeOfJpeg(jpeg)

    if (jpeg.length > PICTURE_MAX || size?.width !== PICTURE_SIZE || size.height !== PICTURE_SIZE)
      throw new Sorry('We can’t use that picture. Try another one.')

    await this.parts.store.setPicture(me, jpeg)

    return 'Your new picture’s up.'
  }

  /** The picture at an address, if there's still one there. */
  picture(id: string) {
    return this.parts.store.picture(id)
  }
}
