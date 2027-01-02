import {
  CITY_OWNER,
  FURNITURE,
  HOUR,
  MARKET_COLOURS,
  ROOMS,
  SHELLS,
  areaOf,
  blocksWindow,
  fits,
  furnitureOf,
  overlap,
  thingName,
  underWindow,
  type Colour,
  type FurnitureId,
  type HomeModelId,
  type Spot,
  type Thing,
  type ThingView,
  type Turn,
  type Use,
} from '@singularity/shared'

import { quirk } from '../people/wardrobe.ts'

import { clamp, type City, type Person } from '../game/world.ts'

export const MOST_THINGS = 20

/** How many things the second-hand stall has room for. */
const STALL = 12

/** What a home needs to have in it to be as cosy as it gets. */
const COSIEST = 14

/** Light enough to carry around without a home to keep it in. */
const IN_A_BAG = 8

/** How much money makes someone likely to arrive with more than the basics. */
const COMFORTABLE = 300

const PAINTS: Colour[] = ['white', 'sand', 'brown', 'black', 'green', 'navy']

/** The colours some things come in. Everything else comes in all of them. */
const COMES_IN: Partial<Record<FurnitureId, Colour[]>> = {
  table: PAINTS,
  coffee_table: PAINTS,
  desk: PAINTS,
  bookshelf: PAINTS,
  drawers: PAINTS,
  wardrobe: PAINTS,
  tv: PAINTS,
  piano: PAINTS,
  teddy: ['brown', 'sand', 'grey', 'white', 'pink'],
}

/** What the people who were here from the start already had. */
const FIRST_THINGS: Record<string, FurnitureId[]> = {
  ada: ['bed', 'sofa', 'table', 'chair', 'chair', 'plant', 'picture'],
  sami: ['bed', 'toy_box', 'teddy'],
  tomas: ['bed', 'armchair', 'table', 'chair', 'radio'],
  edda: ['double_bed', 'sofa', 'armchair', 'piano', 'bookshelf', 'table', 'chair', 'chair', 'rug', 'lamp', 'picture', 'plant'],
  mei: ['bed', 'desk', 'chair', 'bookshelf'],
  raj: ['double_bed', 'sofa', 'tv', 'coffee_table', 'lamp', 'wardrobe'],
  iris: ['bed', 'sofa', 'table', 'chair', 'plant', 'picture'],
  kofi: ['bed', 'armchair', 'bookshelf', 'table', 'chair', 'radio', 'plant'],
  nia: ['bed', 'sofa', 'tv', 'table', 'chair'],
  joss: ['bed', 'chair', 'radio', 'lamp'],
}

const PASTIMES: Partial<Record<FurnitureId, { text: string; child?: boolean }>> = {
  bookshelf: { text: 'Reading at home' },
  piano: { text: 'Playing the piano at home' },
  tv: { text: 'Watching TV at home' },
  radio: { text: 'Singing along to the radio' },
  plant: { text: 'Watering the plants' },
  sofa: { text: 'Stretched out on the sofa' },
  armchair: { text: 'Curled up in the armchair' },
  desk: { text: 'Writing something at the desk' },
  toy_box: { text: 'Building something out of toys', child: true },
  teddy: { text: 'Telling the teddy bear a secret', child: true },
}

/** A number from 0 to 1 that's always the same for the same thing in the same spot, so rooms don't all look alike. */
const whim = (id: number, { room, x, y, turn }: Spot) =>
  (Math.imul(id * 97 + room * 31 + x * 73 + y * 151 + turn * 37, 2654435761) >>> 0) / 4294967296

/** What a home does for the people in it. */
interface Comforts {
  at: number
  bed: boolean
  seat: boolean
  /** Something to listen to. */
  voices: boolean
  cosy: number
}

const TURNS: Turn[] = [0, 1, 2, 3]

/** The furniture and belongings people own, where each one stands, and what it does for a home. */
export class Belongings {
  private readonly city: City
  private readonly comforts = new Map<string, Comforts>()

  constructor(city: City) {
    this.city = city
  }

  all(): Thing[] {
    return (this.city.state.things ??= [])
  }

  find(id: number) {
    return this.all().find((t) => t.id === id)
  }

  ownedBy(id: string) {
    return this.all().filter((t) => t.owner === id)
  }

  /** What's for sale second-hand. */
  stall() {
    return this.ownedBy(CITY_OWNER)
  }

  /** Everything standing in someone's home, whoever it belongs to. */
  around(p: Person) {
    if (!p.address) return []

    const residents = new Set(this.residents(p).map((o) => o.id))

    return this.all().filter((t) => t.spot && residents.has(t.owner))
  }

  private residents(p: Person) {
    return p.address ? this.city.living().filter((o) => o.address === p.address) : [p]
  }

  model(p: Person): HomeModelId | null {
    return (p.address && this.city.state.homes?.find((h) => h.id === p.address)?.model) || null
  }

  /** The colour someone would choose for something. */
  colour(p: Person, kind: FurnitureId): Colour {
    const liking = (c: Colour) => quirk(`${p.id}:${c}`) * 0.9 + quirk(`${p.id}:${kind}:${c}`) * 0.7
    const colours = COMES_IN[kind] ?? MARKET_COLOURS

    return colours.reduce((best, c) => (liking(c) > liking(best) ? c : best))
  }

  add(p: Person, kind: FurnitureId, colour = this.colour(p, kind)): Thing {
    const thing: Thing = { id: this.city.state.nextId++, kind, colour, owner: p.id, spot: null, since: this.city.state.time }

    this.all().push(thing)

    return thing
  }

  /** Brings a set from the shop into someone's home, and finds room for what fits. */
  receive(p: Person, things: Pick<Thing, 'kind' | 'colour'>[], parcel: string) {
    for (const { kind, colour } of things) this.add(p, kind, colour).parcel = parcel

    this.unpack(p)
  }

  /** Takes back everything that came in a parcel, whoever has it now. */
  sendBack(parcel: string) {
    this.city.state.things = this.all().filter((t) => t.parcel !== parcel)
  }

  /** Gives someone who has just arrived, or never had any, a few things of their own. */
  settle(p: Person) {
    if (p.furnished || this.city.ageOf(p) < 3) return

    p.furnished = true
    for (const kind of FIRST_THINGS[p.id] ?? this.basics(p)) this.add(p, kind)
    this.unpack(p)
  }

  private basics(p: Person): FurnitureId[] {
    const small = this.best(p, ['radio', 'plant', 'picture', 'lamp'])

    if (!p.address) return [this.city.ageOf(p) < 13 ? 'teddy' : this.best(p, ['plant', 'picture', 'radio'])]
    if (!this.city.isAdult(p)) return ['bed', this.city.ageOf(p) < 13 ? 'teddy' : small]

    const rich = this.city.moneyOf(p.id) >= COMFORTABLE

    return ['bed', 'table', 'chair', small, ...(rich ? [this.best(p, ['sofa', 'armchair', 'bookshelf'])] : [])]
  }

  private best(p: Person, kinds: FurnitureId[]) {
    return kinds.reduce((a, b) => (quirk(`${p.id}:${b}`) > quirk(`${p.id}:${a}`) ? b : a))
  }

  /** Puts everything someone owns in boxes. */
  pack(p: Person) {
    for (const t of this.ownedBy(p.id)) t.spot = null
  }

  /** Finds a place for everything that fits, biggest first. The rest stays packed. */
  unpack(p: Person) {
    const squares = ({ kind }: Thing) => FURNITURE[kind].size[0] * FURNITURE[kind].size[1]

    for (const t of this.ownedBy(p.id).sort((a, b) => squares(b) - squares(a) || a.id - b.id))
      if (!t.spot) t.spot = this.place(p, t)
  }

  /** The best place for something in someone's home, or null when there's no room. */
  place(p: Person, { id, kind }: Pick<Thing, 'id' | 'kind'>, avoid?: Spot): Spot | null {
    const model = this.model(p)

    if (!model) return null

    const others = this.around(p).filter((t) => t.id !== id)
    let best: { spot: Spot; score: number } | null = null

    for (const spot of this.spots(model, others, kind)) {
      if (avoid && avoid.room === spot.room && Math.hypot(avoid.x - spot.x, avoid.y - spot.y) < 2) continue

      const score = this.suits(model, others, kind, spot) + whim(id, spot) * 0.5

      if (!best || score > best.score) best = { spot, score }
    }

    return best?.spot ?? null
  }

  hasRoomFor(p: Person, kind: FurnitureId) {
    const model = this.model(p)

    return model ? !this.spots(model, this.around(p), kind).next().done : furnitureOf(kind).weight <= IN_A_BAG
  }

  /** Whether something of someone's would fit in a spot at home. */
  canStand(p: Person, t: Thing, spot: Spot) {
    const model = this.model(p)

    return (
      !!model &&
      fits(
        model,
        this.around(p).filter((o) => o !== t),
        t.kind,
        spot,
      )
    )
  }

  private *spots(model: HomeModelId, others: Thing[], kind: FurnitureId): Generator<Spot> {
    for (const [room, { kind: shell }] of ROOMS[model].entries())
      for (const turn of furnitureOf(kind).hangs ? TURNS.slice(0, 2) : TURNS)
        for (let x = 0; x < SHELLS[shell].w; x++)
          for (let y = 0; y < SHELLS[shell].d; y++) {
            const spot = { room, x, y, turn }

            if (fits(model, others, kind, spot)) yield spot
          }
  }

  /** How sensible a spot is for something, higher being better. */
  private suits(model: HomeModelId, others: Thing[], kind: FurnitureId, spot: Spot) {
    const room = ROOMS[model][spot.room]!.kind
    const { w, d } = SHELLS[room]
    const { hugs, hangs, rooms } = furnitureOf(kind)
    const area = areaOf(kind, spot)
    const here = others.filter((o) => o.spot!.room === spot.room)
    const belongs = rooms.indexOf(room)
    const middle = Math.hypot(area.x + area.w / 2 - w / 2, area.y + area.d / 2 - d / 2)
    const backed = [area.y === 0, area.x === 0, area.y + area.d === d, area.x + area.w === w][spot.turn]
    const touching = (kinds: FurnitureId[], reach = 0) =>
      here.filter(
        (o) =>
          kinds.includes(o.kind) &&
          overlap(areaOf(o.kind, o.spot!), {
            x: area.x - 1 - reach,
            y: area.y - 1 - reach,
            w: area.w + 2 + reach * 2,
            d: area.d + 2 + reach * 2,
          }),
      )

    let score = belongs < 0 ? -6 : -belongs * 1.5

    if (hangs) return score - here.filter((o) => o.kind === kind).length
    if (blocksWindow(room, kind, spot)) score -= 4
    if (hugs) score += (backed ? 3 : -2) + (spot.turn < 2 ? 1 : 0)
    else if (kind !== 'chair') score -= middle * 0.5

    if (kind === 'chair') score += this.drawnUp(here, spot) ? 4 : backed ? 0.5 : -2
    if (kind === 'coffee_table') score += touching(['sofa']).length ? 3 : 0
    if (kind === 'rug') score += touching(['sofa', 'bed', 'double_bed'], -1).length ? 1 : 0
    if (kind === 'lamp') score += touching(['sofa', 'armchair', 'bed', 'double_bed']).length ? 2 : 0
    if (kind === 'plant') score += underWindow(room, kind, spot) ? 1.5 : 0
    if (!this.reachable(here, kind, spot, w, d)) score -= 3

    return score
  }

  /** Whether a chair faces a table or a desk right in front of it. */
  private drawnUp(here: Thing[], { x, y, turn }: Spot) {
    const [dx, dy] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[turn]
    const front = { x: x + dx, y: y + dy, w: 1, d: 1 }

    return here.some((o) => (o.kind === 'table' || o.kind === 'desk') && overlap(areaOf(o.kind, o.spot!), front))
  }

  /** Whether there's a clear square in front of something, and it doesn't shut in anything that's there. */
  private reachable(here: Thing[], kind: FurnitureId, spot: Spot, w: number, d: number) {
    const front = (k: FurnitureId, s: Spot) => {
      const a = areaOf(k, s)

      return [
        { ...a, y: a.y + a.d, d: 1 },
        { ...a, x: a.x + a.w, w: 1 },
        { ...a, y: a.y - 1, d: 1 },
        { ...a, x: a.x - 1, w: 1 },
      ][s.turn]!
    }

    const solid = here.filter((o) => !furnitureOf(o.kind).flat && !furnitureOf(o.kind).hangs && o.kind !== 'chair')
    const ahead = front(kind, spot)
    const open = ahead.x >= 0 && ahead.y >= 0 && ahead.x + ahead.w <= w && ahead.y + ahead.d <= d

    if (furnitureOf(kind).flat) return true
    if (furnitureOf(kind).hugs && (!open || solid.some((o) => overlap(areaOf(o.kind, o.spot!), ahead)))) return false
    if (kind === 'chair' || kind === 'coffee_table') return true

    return !solid.some((o) => furnitureOf(o.kind).hugs && overlap(front(o.kind, o.spot!), areaOf(kind, spot)))
  }

  /** Whether everyone at home has somewhere proper to sleep. A shared room comes with a bed. */
  hasBed(p: Person) {
    if (!p.address) return true

    const sleepers = this.residents(p).filter((o) => this.city.ageOf(o) >= 3).length

    return this.around(p).reduce((sum, t) => sum + (furnitureOf(t.kind).sleeps ?? 0), 0) >= sleepers
  }

  /** How homely someone's home is, from 0 to 1. More of the same doesn't count twice. */
  cosy(p: Person) {
    const kinds = new Set(this.around(p).map((t) => t.kind))

    return clamp([...kinds].reduce((sum, k) => sum + FURNITURE[k].cosy, 0) / COSIEST, 0, 1)
  }

  /** What someone's home does for them. It's worked out every few hours. */
  comfort(p: Person): Comforts {
    const { time } = this.city.state
    const known = this.comforts.get(p.address ?? '')

    if (known && time >= known.at && time - known.at < 3 * HOUR) return known

    const uses = new Set<Use>(this.around(p).flatMap((t) => furnitureOf(t.kind).uses))
    const now = { at: time, bed: this.hasBed(p), seat: uses.has('sit'), voices: uses.has('company'), cosy: this.cosy(p) }

    this.comforts.set(p.address ?? '', now)

    return now
  }

  /** Something to do at home with what's there. */
  pastime(p: Person): string | null {
    const child = this.city.ageOf(p) < 13
    const ideas = this.around(p).flatMap((t) => {
      const idea = PASTIMES[t.kind]

      return idea && (child || !idea.child) ? [idea.text] : []
    })

    return ideas.length ? this.city.pick(ideas) : null
  }

  /** Hands something over, and puts it somewhere in its new home. */
  pass(t: Thing, to: Person, from?: Person) {
    t.owner = to.id
    t.spot = null
    t.since = this.city.state.time
    delete t.from

    if (from) t.from = { id: from.id, name: from.name }

    t.spot = this.place(to, t)
  }

  /** Puts something on the second-hand stall. When it's full, the oldest goes for scrap. */
  toStall(t: Thing) {
    t.owner = CITY_OWNER
    t.spot = null
    delete t.from

    const all = this.all()

    all.push(...all.splice(all.indexOf(t), 1))

    const scrap = this.stall().slice(0, -STALL)

    if (scrap.length) this.city.state.things = all.filter((x) => !scrap.includes(x))
  }

  /** Passes on what someone leaves behind, the dearest first. What the heir has no room for goes to the stall. */
  bequeath(p: Person, heir: Person | null): Thing[] {
    const left = this.ownedBy(p.id).sort((a, b) => FURNITURE[b.kind].price - FURNITURE[a.kind].price)
    const room = heir ? Math.max(0, MOST_THINGS - this.ownedBy(heir.id).length) : 0

    for (const t of left.slice(room)) this.toStall(t)

    const kept = left.slice(0, room)

    for (const t of kept) this.pass(t, heir!, p)

    return kept
  }

  /** What someone knows about the things around them. */
  describe(p: Person) {
    const list = (things: Thing[]) =>
      new Intl.ListFormat('en-GB').format(
        things
          .slice(-8)
          .map((t) => `${thingName(t)}${t.from ? ` from ${t.from.name}` : ''}`),
      )

    const mine = this.ownedBy(p.id)
    const out = mine.filter((t) => t.spot)
    const packed = mine.filter((t) => !t.spot)

    return [
      out.length ? `Your things at home: ${list(out)}.` : '',
      packed.length ? `Still packed away: ${list(packed)}.` : '',
      this.hasBed(p) ? '' : 'There aren’t enough beds at home, so someone sleeps on the floor.',
    ]
      .filter(Boolean)
      .join(' ')
  }

  /** What someone lives with, and what they have packed away. */
  view(p: Person): ThingView[] {
    return [...this.around(p), ...this.ownedBy(p.id).filter((t) => !t.spot)].map((t) => ({
      id: t.id,
      kind: t.kind,
      colour: t.colour,
      spot: t.spot,
      owner: this.city.nameOf(t.owner),
      from: t.from?.name ?? null,
    }))
  }
}
