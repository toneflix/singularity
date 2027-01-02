import {
  PLAIN_LOOK,
  WHISPERS_PER_DAY,
  awarenessStage,
  bustleAt,
  isOutdoors,
  WHOLE_CITY,
  outlook,
  seasonOf,
  stageOf,
  type Brewing,
  type CityGlance,
  type CrowdView,
  type HomeView,
  type IndoorsView,
  type Gaze,
  type NeedName,
  type Personality,
  type PersonDetail,
  type PersonGlance,
  type StoryEvent,
  type VehicleView,
} from '@singularity/shared'
import type { AiGateway } from '../services/ai/ai.ts'
import type { Config } from '../config.ts'
import { Crowds, type Crowd } from './crowds.ts'
import { realDay, type Game } from '../models/game/game.ts'
import { JOBS } from '../models/people/jobs.ts'
import { canRead, canSee, canWatch, sightOf } from '../models/game/sight.ts'
import { bankOf, cashOf, hasMind, purseOf, trustOf, type City, type Person } from '../models/game/world.ts'

const TRAITS: [keyof Person['traits'], string, string][] = [
  ['kind', 'Kind', 'Hard'],
  ['bold', 'Bold', 'Careful'],
  ['honest', 'Honest', 'Slippery'],
  ['social', 'Outgoing', 'Private'],
  ['faith', 'Faithful', 'Sceptical'],
  ['ambition', 'Ambitious', 'Content'],
]

interface Snapshot {
  crowd: Crowd
  city: Omit<CityGlance, 'handlerCash' | 'slots' | 'brewing' | 'asks'>
  brewing: Brewing[]
}

/** What everyone but a character's own handler gets in place of the truth. */
const PRIVATE = {
  bank: 0,
  cash: 0,
  awareness: 'unaware',
  thought: '',
  memories: [],
  personality: null,
  personalityShared: false,
  aim: null,
  spirits: null,
  secrets: [],
  knows: [],
  whispersLeft: 0,
  wardrobe: [],
  belongings: [],
  trust: null,
} satisfies Partial<PersonDetail>

const fromOutside = ({ because: _, ...r }: PersonDetail['relationships'][number]) => ({
  ...r,
  note: '',
  owes: 0,
  owed: 0,
})

/** PERSONALITY.MD without the memories behind its changes. */
const forReading = ({ sections, changes }: Personality): Personality => ({
  sections,
  changes: changes.filter((c) => !c.undone).map((c) => ({ ...c, because: '' })),
})

/** Decides what each part of the world looks like from outside. */
export class Views {
  private readonly city: City
  private readonly cfg: Config
  private readonly ai: AiGateway
  private readonly game: Game
  private readonly crowds = new Crowds()

  constructor(game: Game, cfg: Config) {
    this.game = game
    this.city = game.city
    this.cfg = cfg
    this.ai = game.ai
  }

  private get w() {
    return this.city.state
  }

  /** What the world looks like right now, ready to be shown to any number of handlers. */
  snapshot(): Snapshot {
    const { time, people } = this.w
    const isBaby = (p: Person) => stageOf(this.city.ageOf(p)).id === 'baby'
    const crowd = this.crowds.now(people, bustleAt(time, this.game.simulation.weather.now), isBaby)

    return {
      crowd,
      city: this.cityNow(crowd.living),
      brewing: this.game.unfinished.all(),
    }
  }

  /** One handler's view of it. */
  seenBy(
    handler: string,
    { crowd, city, brewing }: Snapshot,
    look: Gaze = WHOLE_CITY,
    open: string | null = null,
    fellows: ReadonlySet<string> = new Set(),
  ): { crowd: CrowdView; city: CityGlance } {
    return {
      crowd: this.crowdFor(handler, { crowd, brewing }, look, open, fellows),
      city: {
        ...city,
        handlerCash: this.city.balance(purseOf(handler)),
        slots: this.game.arrivals.slots(handler),
        brewing: this.game.unfinished.seenBy(handler, brewing),
        asks: this.game.asks.seenBy(handler),
      },
    }
  }

  /** The people one handler sees on the map from where they're looking. */
  crowdFor(
    handler: string,
    { crowd, brewing }: Pick<Snapshot, 'crowd' | 'brewing'>,
    look: Gaze,
    open: string | null,
    fellows: ReadonlySet<string>,
  ): CrowdView {
    const busy = this.game.unfinished.seenBy(handler, brewing).flatMap((b) => b.who)
    const view = crowd.from(look, handler, [look.find, open], busy)

    return {
      ...view,
      people: view.people.map((p) => this.glance(p, handler, fellows)),
      homes: crowd.homesOf([handler, ...fellows]),
    }
  }

  isSingle(p: Person) {
    return !Object.values(p.relationships).some((r) => r.label === 'partner' && this.w.people[r.id]?.alive)
  }

  glance(p: Person, handler: string, fellows: ReadonlySet<string> = new Set()): PersonGlance {
    return {
      ...this.person(p),
      doing: this.doingOf(p, handler),
      yours: p.handler === handler,
      address: (canWatch(p, handler, fellows) && p.address) || null,
    }
  }

  /** Their job, or what they do instead. */
  occupation(p: Person) {
    if (p.job) return JOBS[p.job].title

    const age = this.city.ageOf(p)

    if (this.city.isAdult(p)) return age >= 65 ? 'retired' : 'looking for work'

    return age < 3 ? 'baby' : 'at school'
  }

  /** The part of the story this handler can see. */
  story(events: StoryEvent[], handler: string, fellows: ReadonlySet<string>) {
    if (!events.some((e) => e.private)) return events

    const sight = this.sight(handler, fellows)

    return events.filter((e) => canSee(e, sight))
  }

  sight(handler: string, fellows: ReadonlySet<string>) {
    return sightOf(Object.values(this.w.people), handler, fellows)
  }

  /** What someone's doing. A couple's time together at home is only for their own handlers. */
  private doingOf(p: Person, handler?: string) {
    const kissing = this.crowds.embracedBy(p.id)
    const close = kissing ?? (p.doing.what === 'rest' && p.doing.with?.[0])
    const isHome = kissing ? !!p.embrace?.home : !isOutdoors(p.place)
    const isTheirs = [p.handler, this.w.people[close || '']?.handler].includes(handler)

    if (close && isHome && !isTheirs) return 'At home'

    return kissing ? `Kissing ${this.city.nameOf(kissing)}` : p.doing.text
  }

  private person(p: Person): Omit<PersonGlance, 'yours' | 'address'> {
    const low =
      (Object.entries(p.needs) as [NeedName, number][]).filter(([, v]) => v < 25).sort((a, b) => a[1] - b[1])[0]?.[0] ??
      null

    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      age: this.city.ageOf(p),
      job: this.occupation(p),
      place: p.place,
      doing: this.doingOf(p, p.handler),
      asleep: p.doing.what === 'sleep',
      alive: p.alive,
      free: p.kind === 'character' && p.alive && !p.handler,
      low,
      bubble: p.bubble && this.w.time - p.bubble.at < 60 ? p.bubble : null,
      look: p.look ?? PLAIN_LOOK,
      wearing: p.wearing ?? {},
      exposure: p.alive ? this.game.simulation.weather.exposure(p) : null,
      alone: p.alone ? { until: this.game.untilLost(p) } : null,
      single: this.isSingle(p),
      riding: p.alive ? (p.riding ?? null) : null,
    }
  }

  detail(p: Person, handler: string, fellows: ReadonlySet<string> = new Set()): PersonDetail {
    const all = this.everything(p, p.handler === handler)

    if (all.yours) return all

    return {
      ...all,
      ...PRIVATE,
      doing: this.doingOf(p, handler),
      address: (canWatch(p, handler, fellows) && p.address) || null,
      personality: p.personality && canRead(p, handler, fellows) ? forReading(p.personality) : null,
      living: { ...all.living, overdue: 0 },
      relationships: all.relationships.map(fromOutside),
    }
  }

  private everything(p: Person, yours: boolean): PersonDetail {
    const owed = (from: string, to: string) =>
      this.w.debts.filter((d) => d.from === from && d.to === to).reduce((a, d) => a + d.amount, 0)

    const mind = this.game.mindOf(p)

    return {
      ...this.person(p),
      yours,
      address: (yours && p.address) || null,
      surname: p.surname,
      tribe: p.tribe,
      health: Math.round(p.health),
      needs: {
        food: Math.round(p.needs.food),
        rest: Math.round(p.needs.rest),
        company: Math.round(p.needs.company),
        calm: Math.round(p.needs.calm),
      },
      bank: this.city.balance(bankOf(p.id)),
      cash: this.city.balance(cashOf(p.id)),
      home: this.game.simulation.homes.addressOf(p),
      living: this.game.simulation.homes.living(p),
      vehicles: this.game.simulation.vehicles.garage(p),
      mind: mind === 'none' || this.cfg[mind].provider === 'none' ? 'none' : mind,
      awareness: awarenessStage(p.awareness),
      thought: p.thought,
      relationships: Object.values(p.relationships)
        .filter((r) => this.w.people[r.id] && (r.label !== 'neighbour' || Math.abs(r.closeness) >= 5))
        .sort((a, b) => b.closeness - a.closeness)
        .slice(0, 12)
        .map(({ mark: _, ...r }) => ({
          ...r,
          name: this.city.nameOf(r.id),
          owes: owed(p.id, r.id),
          owed: owed(r.id, p.id),
        })),
      memories: hasMind(p)
        ? p.memories
            .slice(-30)
            .reverse()
            .map(({ lesson: _, tense: __, gave: ___, ...m }) => m)
        : [],
      personality: p.personality,
      personalityShared: !p.keepsPersonality,
      traits: TRAITS.flatMap(([k, high, low]) => (p.traits[k] >= 0.7 ? [high] : p.traits[k] <= 0.3 ? [low] : [])).slice(
        0,
        4,
      ),
      ...this.inside(p),
      whispersLeft: p.whispers.day === realDay(this.ai.now()) ? WHISPERS_PER_DAY - p.whispers.used : WHISPERS_PER_DAY,
      skills: p.skills ?? [],
      wardrobe: p.wardrobe ?? [],
      belongings: this.game.simulation.homes.things.view(p),
      spirits: this.game.simulation.spirits.view(p),
      standing: this.game.simulation.standing.view(p),
      trust: p.trust ? { amount: this.city.balance(trustOf(p.id)), found: p.trust.found } : null,
    }
  }

  /** What only their handler can see: what they're after, what they hide and what they've found out. */
  private inside(p: Person): Pick<PersonDetail, 'aim' | 'secrets' | 'knows'> {
    if (!hasMind(p)) return { aim: null, secrets: [], knows: [] }

    const { aims, secrets } = this.game.decisions

    return {
      aim: aims.glance(p),
      secrets: secrets
        .ownedBy(p)
        .map((s) => ({ id: s.id, text: s.mine, knownBy: s.knownBy.map((id) => this.city.nameOf(id)), out: s.out })),
      knows: secrets
        .knownTo(p)
        .filter((s) => !s.out)
        .map((s) => ({ id: s.id, about: s.owner, text: s.theirs })),
    }
  }

  homes(): HomeView[] {
    const { homes } = this.game.simulation

    return homes.all().map((h) => homes.view(h))
  }

  /** Inside some homes, leaving out any where no character of this handler's or their fellows' lives. */
  indoors(handler: string, ids: readonly string[], fellows: ReadonlySet<string> = new Set()): IndoorsView[] {
    const { homes } = this.game.simulation

    return ids.flatMap((id) => {
      const home = homes.deeds.find(id)
      const watched = home ? homes.residents(home).filter((p) => canWatch(p, handler, fellows)) : []
      const own = watched.find((p) => p.handler === handler)
      const host = own ?? watched[0]

      if (!home || !host) return []

      return {
        id,
        people: homes.inside(home).map((p) => ({
          ...this.glance(p, handler, fellows),
          what: p.doing.what,
          close: (p.doing.what === 'rest' && p.doing.with?.[0]) || null,
        })),
        embraces: this.crowds.embracesIn(id),
        things: homes.things
          .view(host)
          .filter((t) => t.spot)
          .map((t) => (own ? t : { ...t, from: null })),
      }
    })
  }

  vehicles(): VehicleView[] {
    const { vehicles } = this.game.simulation

    return vehicles.all().map((v) => vehicles.view(v))
  }

  private cityNow(living: number): Snapshot['city'] {
    const { weather } = this.game.simulation

    return {
      time: this.w.time,
      baseYear: this.cfg.baseYear,
      speed: this.cfg.speed,
      treasury: this.city.balance('city'),
      living,
      room: this.game.arrivals.room(),
      supply: this.w.supply,
      weather: { ...weather.now, season: seasonOf(this.w.time), outlook: outlook(weather.seed, this.w.time) },
      ai: { provider: this.cfg.full.provider, model: this.cfg.full.model, ...this.ai.usage(this.w) },
    }
  }
}
