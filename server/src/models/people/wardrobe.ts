import {
  CLOTHES,
  MARKET_COLOURS,
  NEEDED,
  PLAIN_LOOK,
  SLOTS,
  aPiece,
  garmentOf,
  isOutdoors,
  isWet,
  pieceName,
  samePiece,
  warmthOf,
  type Colour,
  type Outfit,
  type Owned,
  type Piece,
  type Slot,
} from '@singularity/shared'

import { Climate, warmthNeeded } from '../city/climate.ts'

import { FIRST_LOOKS, anyLook } from './firstlooks.ts'

import { clamp, type City, type JobId, type Person } from '../game/world.ts'

/** What someone thinks of a thing another person has on. */
export type View = 'admire' | 'tease' | 'scorn'

export interface Remark {
  piece: Piece
  view: View
}

/** Why someone is getting dressed. */
export type Mood = 'work' | 'free' | 'best' | 'comfy'

const BRIGHT: Colour[] = ['red', 'coral', 'yellow', 'pink', 'purple', 'teal']

const WORKWEAR: Partial<Record<JobId, { jacket?: string; shoes?: string; smart?: boolean; outside?: boolean }>> = {
  baker: { jacket: 'apron' },
  grocer: { jacket: 'apron' },
  barkeep: { jacket: 'apron' },
  docker: { shoes: 'boots', outside: true },
  foreman: { shoes: 'boots', outside: true },
  courier: { outside: true },
  engineer: { shoes: 'boots' },
  water: { shoes: 'boots' },
  officer: { smart: true, outside: true },
  teacher: { smart: true },
  clerk: { smart: true },
  seller: { smart: true },
}

/** How often each extra goes on, when someone owns one. */
const EXTRAS: Partial<Record<Slot, number>> = {
  jacket: 0.55,
  hat: 0.3,
  neck: 0.45,
  glasses: 1,
  bag: 0.5,
  hands: 0,
  umbrella: 0,
}

/** What goes on last before going out, and can change without starting again. */
const OUTER: Slot[] = ['jacket', 'hat', 'neck', 'hands', 'umbrella']

/** What gets left by the door. */
const COATS = ['coat', 'raincoat']

const MOST_OWNED = 24

/** Nobody buys more clothes this soon after the last time, in game minutes. */
const BETWEEN_SHOPPING = 3 * 1440

/** Something they need for the weather can't wait as long. */
const BETWEEN_NEEDS = 1440

/** Anything that keeps off this much counts as rain gear. */
const RAINPROOF = 0.8

/** How much money makes someone likely to arrive with a proper coat. */
const COMFORTABLE = 300

/** A number from -1 to 1 that's always the same for the same words. */
export function quirk(words: string) {
  let h = 2166136261

  for (const c of words) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0

  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0

  return ((h ^ (h >>> 13)) >>> 0) / 2147483648 - 1
}

const everyPiece = (slot: Slot): Piece[] =>
  Object.keys(CLOTHES[slot]).flatMap((kind) =>
    MARKET_COLOURS.map((colour) => ({ slot, kind, colour })),
  )

/** What people own, what they put on, and what they make of each other's clothes. */
export class Wardrobe {
  private readonly city: City
  private readonly weather: Climate

  constructor(city: City, weather = new Climate(city)) {
    this.city = city
    this.weather = weather
  }

  /** Gives anyone who arrived without a look or clothes both. */
  settle(p: Person) {
    const first = FIRST_LOOKS[p.id]

    p.look ??= first ? { ...PLAIN_LOOK, ...first.look } : anyLook(this.city, p)
    if (!p.wearing?.top && this.city.ageOf(p) >= 3) this.start(p, first?.outfit ?? this.firstOutfit(p))
  }

  /** Someone starts out with what they have on, and a few more things they'd pick for themselves. */
  start(p: Person, wearing: Outfit) {
    p.wearing = wearing
    p.wardrobe = Object.values(wearing).map((piece) => ({ ...piece, liked: 1 }))

    for (const slot of ['top', 'top', 'bottom', 'jacket'] as const) this.own(p, this.favourite(p, slot))

    this.packForWeather(p)
  }

  /** Careful people arrive ready for rain. Poor people arrive without a coat. */
  private packForWeather(p: Person) {
    const colour = this.favourite(p, 'top').colour
    const child = !this.city.isAdult(p)

    if (child || this.city.moneyOf(p.id) >= COMFORTABLE) this.own(p, { slot: 'jacket', kind: 'coat', colour })
    if (child || p.traits.bold < 0.5) this.own(p, { slot: 'umbrella', kind: 'umbrella', colour })

    this.own(p, this.city.pick([{ slot: 'hands', kind: 'gloves', colour }, { slot: 'hat', kind: 'beanie', colour }]))
  }

  private firstOutfit(p: Person): Outfit {
    return Object.fromEntries(NEEDED.map((slot) => [slot, this.favourite(p, slot)]))
  }

  /** What someone would pick for themselves and doesn't own yet. */
  private favourite(p: Person, slot: Slot): Piece {
    const owned = p.wardrobe ?? []
    const spare = everyPiece(slot).filter((x) => !owned.some((o) => o.slot === slot && o.kind === x.kind))
    const choices = spare.length ? spare : everyPiece(slot).filter((x) => !owned.some((o) => samePiece(o, x)))

    return choices.reduce((best, x) => (this.taste(p, x) > this.taste(p, best) ? x : best))
  }

  /** How much someone likes a piece of clothing, from about -2 to 2. It follows from who they are. */
  taste(p: Person, piece: Piece) {
    const { bold, social, ambition } = p.traits
    const smart = (garmentOf(piece).smart / 3 - 0.4) * (ambition - 0.4) * 2
    const bright = (BRIGHT.includes(piece.colour) ? 1 : -0.4) * (bold + social - 1)

    const lean = p.pronoun === 'he' && (piece.kind === 'skirt' || piece.kind === 'long') ? -1.2 : 0

    return lean + smart + bright + quirk(`${p.id}:${piece.colour}`) * 0.9 + quirk(`${p.id}:${piece.kind}`) * 0.6
  }

  /** Ambitious people who aren't respected yet dress to change that. */
  private strives(p: Person) {
    return p.traits.ambition >= 0.6 && (p.standing?.score ?? 50) < 60
  }

  /** How much someone wants to buy a piece. */
  longing(p: Person, piece: Piece) {
    return this.taste(p, piece) + (this.strives(p) ? (garmentOf(piece).smart - 1) * 0.5 : 0)
  }

  /** How well turned out someone is, from 0 to 1. The right clothes for the job always count as smart. */
  polish(p: Person) {
    const job = (p.job && WORKWEAR[p.job]) ?? {}
    const smart = (slot: Slot) => {
      const piece = p.wearing?.[slot]

      if (!piece) return 0

      return piece.kind === job.jacket || piece.kind === job.shoes ? 2.5 : garmentOf(piece).smart
    }

    const basics = NEEDED.reduce((sum, slot) => sum + smart(slot), 0) / (NEEDED.length * 3)
    const loud = Object.values(p.wearing ?? {}).filter((x) => BRIGHT.includes(x.colour)).length

    return clamp(basics * 0.75 + smart('jacket') * 0.07 + smart('neck') * 0.03 - Math.max(0, loud - 2) * 0.1, 0, 1)
  }

  private own(p: Person, piece: Piece): Owned {
    const mine = { ...piece, liked: 1 }
    const wardrobe = (p.wardrobe ??= [])

    wardrobe.push(mine)

    if (wardrobe.length > MOST_OWNED) {
      const worn = Object.values(p.wearing ?? {})
      const worst = wardrobe
        .filter((o) => o !== mine && !o.parcel && !worn.some((w) => samePiece(w, o)))
        .filter((o) => wardrobe.filter((x) => x.slot === o.slot).length > 1)
        .sort((a, b) => a.liked - b.liked)[0]

      if (worst) wardrobe.splice(wardrobe.indexOf(worst), 1)
    }

    return mine
  }

  /** How much someone lets the weather decide what they wear, from 0.2 to 1. */
  private sense(p: Person, mood: Mood) {
    return clamp(1.2 - p.traits.bold * 0.8 - (mood === 'best' ? 0.3 : 0), 0.2, 1)
  }

  /** How well a piece suits the weather, given what's already on. */
  private suits(p: Person, piece: Piece, wearing: Outfit, mood: Mood) {
    const { feels, wet } = this.weather.ahead(p.traits.bold < 0.5)
    const { warmth, dry } = garmentOf(piece)
    const need = warmthNeeded(feels)
    const most = Math.max(...Object.values(CLOTHES[piece.slot]).map((g) => g.warmth))

    if ((NEEDED as readonly Slot[]).includes(piece.slot))
      return -Math.abs(warmth - most * clamp(need / 9, 0, 1)) * this.sense(p, mood)

    const short = need - warmthOf(wearing)
    const warms = short > 0 ? Math.min(warmth, short) * 0.9 : -warmth * Math.min(1, -short / 3) * 0.7
    const keepsDry = wet ? dry * 4 : piece.slot === 'umbrella' ? -12 : 0

    return (warms + keepsDry) * this.sense(p, mood)
  }

  /** Puts on a coat, or leaves one behind, when what someone has on doesn't suit the weather outside. */
  wrapUp(p: Person, mood: Mood = 'free') {
    if (this.city.ageOf(p) < 3 || !p.wearing || !p.wardrobe) return

    const sense = this.sense(p, mood)
    const { feels, wet } = this.weather.ahead(p.traits.bold < 0.5)
    const spare = warmthOf(p.wearing) - warmthNeeded(feels)
    const fine = spare > -2 && spare < 5 && (!wet || this.weather.cover(p) >= RAINPROOF)

    if (fine || (mood !== 'work' && this.city.random() > sense + 0.3)) return

    const kept = Object.values(p.wearing).filter((x) => !OUTER.includes(x.slot) || x.kind === 'apron')
    const slots = OUTER.filter((slot) => !kept.some((x) => x.slot === slot))

    p.wearing = this.choose(p, slots, Object.fromEntries(kept.map((x) => [x.slot, x])), mood)
  }

  /** Folds the umbrella under a roof, takes gloves off indoors, and hangs up coats at home. */
  comeIn(p: Person) {
    if (!p.wearing) return

    this.foldUmbrella(p)

    const rest = { ...p.wearing }

    if (!isOutdoors(p.place)) delete rest.hands
    if (p.place === p.home && rest.jacket && COATS.includes(rest.jacket.kind)) delete rest.jacket

    p.wearing = rest
  }

  foldUmbrella(p: Person) {
    if (!p.wearing) return

    const { umbrella: _, ...rest } = p.wearing

    p.wearing = rest
  }

  /** What would help someone most and isn't in their wardrobe: something warm, or something for the rain. */
  lacks(p: Person): 'warm' | 'dry' | null {
    const owned = p.wardrobe ?? []
    const warmest = SLOTS.reduce(
      (sum, slot) => sum + Math.max(0, ...owned.filter((o) => o.slot === slot).map((o) => garmentOf(o).warmth)),
      0,
    )

    const { feels, wet } = this.weather.ahead(true)

    if (warmest < warmthNeeded(feels) - 2) return 'warm'

    return wet && !owned.some((o) => garmentOf(o).dry >= RAINPROOF) ? 'dry' : null
  }

  /** Whether a piece is what someone lacks. */
  helps(p: Person, piece: Piece) {
    const lack = this.lacks(p)
    const { warmth, dry } = garmentOf(piece)

    if (lack === 'dry') return dry >= RAINPROOF
    if (lack !== 'warm') return false

    return !(p.wardrobe ?? []).some((o) => o.slot === piece.slot && garmentOf(o).warmth >= warmth) && warmth > 0
  }

  /** Something a person has on that would help someone who's cold or wet. */
  spareFor(p: Person, other: Person): Piece | null {
    const need = this.weather.exposure(other)

    if (need !== 'cold' && need !== 'soaked') return null

    const gain = (piece: Piece) => {
      const on = other.wearing?.[piece.slot]
      const { warmth, dry } = garmentOf(piece)
      const now = on ? garmentOf(on) : { warmth: 0, dry: 0 }

      return warmth - now.warmth + (isWet(this.weather.now) ? (dry - now.dry) * 3 : 0)
    }

    return (
      OUTER.flatMap((slot) => p.wearing?.[slot] ?? [])
        .filter((piece) => !p.wardrobe?.some((o) => o.parcel && samePiece(o, piece)))
        .filter((piece) => gain(piece) >= 1)
        .sort((a, b) => gain(a) - gain(b))[0] ?? null
    )
  }

  /** Someone takes something off and gives it away for good. */
  handOver(p: Person, other: Person, piece: Piece) {
    if (!p.wearing?.[piece.slot] || !samePiece(p.wearing[piece.slot]!, piece)) return false

    const { slot, kind, colour } = piece
    const { [slot]: _, ...rest } = p.wearing

    p.wearing = rest
    p.wardrobe = (p.wardrobe ?? []).filter((o) => !samePiece(o, piece))
    this.own(other, { slot, kind, colour }).liked = 3
    other.wearing = { ...other.wearing, [slot]: { slot, kind, colour } }

    return true
  }

  /** Gets someone dressed from what they own. */
  dress(p: Person, mood: Mood) {
    if (this.city.ageOf(p) < 3) return
    this.settle(p)

    p.wearing = this.choose(p, SLOTS, {}, mood)
  }

  /** Fills some slots, one after the other, on top of what's already on. */
  private choose(p: Person, slots: Slot[], on: Outfit, mood: Mood): Outfit {
    const job = mood === 'work' && p.job ? (WORKWEAR[p.job] ?? {}) : {}

    if (job.jacket && !p.wardrobe!.some((o) => o.kind === job.jacket))
      this.own(p, { slot: 'jacket', kind: job.jacket, colour: 'white' })

    // Nobody can hold an umbrella and a crate, so the city gives everyone who works outside a raincoat.
    const raining = !!job.outside && this.weather.ahead(true).wet

    if (raining && !p.wardrobe!.some((o) => o.kind === 'raincoat'))
      this.own(p, { slot: 'jacket', kind: 'raincoat', colour: 'yellow' })

    const before = p.wearing!
    const wantSmart = mood === 'best' || job.smart ? 1.2 : mood === 'comfy' ? -1.2 : this.strives(p) ? 0.8 : 0
    const wearing: Outfit = { ...on }
    const suits = (o: Owned) => this.suits(p, o, wearing, mood)
    const score = (o: Owned) =>
      this.taste(p, o) * 0.6 +
      o.liked * 0.5 +
      wantSmart * (garmentOf(o).smart - 1.5) +
      (o.kind === job.jacket || o.kind === job.shoes || (raining && o.kind === 'raincoat') ? 8 : o.kind === 'apron' ? -9 : 0) +
      suits(o) -
      (Object.values(wearing).some((w) => w.colour === o.colour && BRIGHT.includes(o.colour)) ? 1.5 : 0) -
      (before[o.slot] && samePiece(before[o.slot]!, o) ? 1 : 0) +
      this.city.random() * 1.5

    for (const slot of slots) {
      if (slot === 'umbrella' && job.outside) continue

      const best = p
        .wardrobe!.filter((o) => o.slot === slot)
        .map((o) => ({ o, s: score(o) }))
        .sort((a, b) => b.s - a.s)[0]

      if (!best) continue

      const extra = EXTRAS[slot]

      const wanted = extra === undefined ? 0 : extra + suits(best.o) * 0.35

      if (extra !== undefined && best.s < 6 && (best.s < -1 || this.city.random() > wanted)) continue

      const { kind, colour } = best.o

      wearing[slot] = { slot, kind, colour }
    }

    return wearing
  }

  /** Two things at the market someone might spend their own money on, with anything they need first. */
  offers(p: Person): Piece[] {
    const waited = this.city.state.time - (p.lastShopped ?? p.arrived)
    const needy = this.lacks(p) !== null

    if (!p.wardrobe || waited < (needy ? BETWEEN_NEEDS : BETWEEN_SHOPPING)) return []

    const money = this.city.moneyOf(p.id)
    const stall = SLOTS.flatMap(everyPiece).filter(
      (x) =>
        x.kind !== 'apron' &&
        garmentOf(x).price * (needy && this.helps(p, x) ? 2.5 : 5) < money &&
        !p.wardrobe!.some((o) => samePiece(o, x)),
    )

    if (!stall.length) return []

    const useful = needy ? stall.filter((x) => this.helps(p, x)) : []

    if (!useful.length && waited < BETWEEN_SHOPPING) return []

    const seen = Array.from({ length: 12 }, () => this.city.pick(useful.length ? useful : stall)).sort(
      (a, b) => this.longing(p, b) - this.longing(p, a),
    )

    return seen.filter((x, i) => seen.findIndex((y) => y.kind === x.kind) === i).slice(0, 2)
  }

  /** Puts a set from the shop in someone's wardrobe. They try it on right away. */
  receive(p: Person, wear: Outfit, parcel: string) {
    this.settle(p)

    for (const piece of Object.values(wear)) {
      const mine = this.own(p, piece)

      mine.liked = 3
      mine.parcel = parcel
    }

    p.wearing = { ...p.wearing, ...wear }
  }

  /** Takes back everything that came in a parcel. */
  sendBack(p: Person, parcel: string) {
    const gone = (p.wardrobe ?? []).filter((o) => o.parcel === parcel)

    if (!gone.length) return

    p.wardrobe = p.wardrobe!.filter((o) => !gone.includes(o))
    if (Object.values(p.wearing ?? {}).some((w) => gone.some((o) => samePiece(o, w)))) this.dress(p, 'free')
  }

  buy(p: Person, piece: Piece): boolean {
    if (!this.city.pay(p.id, 'city', garmentOf(piece).price, `${aPiece(piece)} from the market`)) return false

    this.own(p, piece).liked = 2
    p.lastShopped = this.city.state.time
    p.wearing = { ...p.wearing, [piece.slot]: piece }

    return true
  }

  /** How much attention someone pays to what people have on, from 0 to 1. */
  eye(p: Person) {
    const { social, ambition, bold } = p.traits

    return social * 0.5 + ambition * 0.3 + bold * 0.2
  }

  notices = (p: Person) => this.city.ageOf(p) >= 3 && this.eye(p) >= 0.5

  /** What stands out about someone's clothes, to the person looking. */
  private standout(p: Person, other: Person): { piece: Piece; taste: number } | null {
    const all = Object.values(other.wearing ?? {}).filter((x) => x.slot !== 'bottom' && x.kind !== 'apron')

    return (
      all
        .map((piece) => ({ piece, taste: this.taste(p, piece) }))
        .sort((a, b) => Math.abs(b.taste) - Math.abs(a.taste))[0] ?? null
    )
  }

  /** What someone would say about another person's clothes, if they're the kind to say it. */
  remark(p: Person, other: Person): Remark | null {
    if (!this.notices(p) || this.city.ageOf(other) < 3) return null

    const found = this.standout(p, other)

    if (!found || p.remarked?.[other.id] === pieceName(found.piece)) return null

    const { piece, taste } = found
    const { kind, bold, social } = p.traits
    const child = this.city.ageOf(other) < 13
    const close = p.relationships[other.id]?.closeness ?? 0

    if (taste > 0.6) return close < -30 ? null : { piece, view: 'admire' }
    if (taste > -0.6) return null
    if (kind < 0.5 && bold > 0.5 && close < 40 && !child) return { piece, view: 'scorn' }

    return social > 0.55 && close > -20 ? { piece, view: 'tease' } : null
  }

  /** A first impression: how far clothes alone move someone who notices them, from -2 to 2. */
  impression(p: Person, other: Person) {
    if (!this.notices(p) || Math.abs(p.relationships[other.id]?.closeness ?? 0) > 25) return 0

    return Math.round(clamp(this.standout(p, other)?.taste ?? 0, -2, 2))
  }

  /** What a remark does to the person who hears it. Returns how much closer or further it leaves them. */
  hear(p: Person, by: Person, { piece, view }: Remark): number {
    const { bold, social, ambition } = p.traits
    const mine = p.wardrobe?.find((o) => samePiece(o, piece))
    const like = (by: number) => mine && (mine.liked = clamp(mine.liked + by, -5, 5))
    const sulk = (by: number) => (p.needs.calm = clamp(p.needs.calm + by, 0, 100))

    by.remarked = { ...by.remarked, [p.id]: pieceName(piece) }

    if (view === 'admire') {
      like(1)
      sulk(6)

      return 2 + Math.round((social + ambition) * 2)
    }

    if (view === 'tease') {
      if (social > 0.55 || bold > 0.6) return 2

      like(-1)
      sulk(-6)

      return -4
    }

    // Bold people wear it more, out of spite.
    like(bold > 0.6 ? 1 : -2)
    sulk(-10)

    return -4 - Math.round((1 - bold) * 6)
  }

  /** What someone has on, in a few words. */
  describe(p: Person) {
    const on = SLOTS.filter((s) => !['glasses', 'bag', 'umbrella'].includes(s)).flatMap((s) => p.wearing?.[s] ?? [])
    const umbrella = p.wearing?.umbrella

    return (
      new Intl.ListFormat('en-GB').format(on.map(aPiece)) + (umbrella ? `, and carrying ${aPiece(umbrella)}` : '')
    )
  }
}
