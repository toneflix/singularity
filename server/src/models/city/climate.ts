import {
  feelsLike,
  garmentOf,
  isCovered,
  isHot,
  isOutdoors,
  isWet,
  seasonOf,
  warmthOf,
  weatherAt,
  type Exposure,
  type Sky,
  type Weather,
} from '@singularity/shared'

import { inWater } from './beach.ts'

import { clamp, type City, type Person, type WeatherState } from '../game/world.ts'

/** How fast each sky soaks someone with nothing to keep it off, in points an hour. */
const SOAKS: Partial<Record<Sky, number>> = { rain: 60, storm: 110, snow: 25 }

const DRIES = { outdoors: 12, indoors: 40 }
const SOAKED = 60

/** How far someone's clothes can be from what the weather needs before it bothers them. */
const TOO_COLD = -3
const FREEZING = -6
const TOO_HOT = 5

/** How many points of warmth being busy or staying soaked is worth. */
const WORKING = 3
const SODDEN = 3

/** What an hour of each does to someone's calm. */
const MISERY: Record<Exposure, number> = { cold: 2.5, soaked: 3, hot: 2 }

/** How much warmth clothes need to add at this temperature. */
export const warmthNeeded = (feels: number) => Math.max(0, (26 - feels) * 0.6)

const NEWS: Partial<Record<Sky, { title: string; text: string; weight: number }>> = {
  rain: { title: 'It starts to rain', text: 'Umbrellas go up all over Saltmere.', weight: 1 },
  storm: { title: 'A storm blows in', text: 'The boats are tied up and the pier is no place to be.', weight: 3 },
  snow: { title: 'It’s snowing', text: 'The whole harbour has gone quiet and white.', weight: 2 },
}

/** The weather over the city, and what it does to people who are out in it. */
export class Climate {
  private readonly city: City

  constructor(city: City) {
    this.city = city
  }

  private get state(): WeatherState {
    return (this.city.state.weather ??= {
      seed: Math.floor(this.city.random() * 2 ** 31),
      stormUntil: 0,
      told: 'clear',
    })
  }

  get seed() {
    return this.state.seed
  }

  get now(): Weather {
    return this.at(this.city.state.time)
  }

  at(time: number): Weather {
    const weather = weatherAt(this.seed, time)

    return time < this.state.stormUntil ? { ...weather, sky: 'storm' } : weather
  }

  /** A storm comes out of nowhere. */
  brew(minutes: number) {
    this.state.stormUntil = this.city.state.time + minutes
    this.state.told = 'storm'
  }

  /** Tells people when the sky changes. */
  hourly() {
    const { sky } = this.now
    const { told } = this.state

    if (sky === told) return

    this.state.told = sky

    const news = NEWS[sky]

    if (news) this.city.tell('news', [], news.title, news.text, news.weight)
  }

  /** How much of the rain someone's clothes keep off, from 0 to 1. */
  cover(p: Person, sky: Sky = this.now.sky) {
    const through = Object.values(p.wearing ?? {}).map((piece) => {
      const { dry } = garmentOf(piece)

      return 1 - (piece.slot === 'umbrella' && sky === 'storm' ? dry * 0.4 : dry)
    })

    return 1 - through.reduce((a, b) => a * b, 1)
  }

  /** How much warmer someone's dressed than they need to be where they are. Below 0 is too cold. */
  private comfort(p: Person) {
    const { now } = this
    const feels = isCovered(p.place) ? now.temperature : feelsLike(now)
    const need = warmthNeeded(feels) + ((p.wet ?? 0) >= SOAKED ? SODDEN : 0)

    return warmthOf(p.wearing ?? {}) + (p.doing.what === 'work' && need > WORKING ? WORKING : 0) - need
  }

  exposure(p: Person): Exposure | null {
    if (this.city.ageOf(p) < 3 || inWater(p)) return null
    if ((p.wet ?? 0) >= SOAKED) return 'soaked'
    if (!isOutdoors(p.place)) return null

    const comfort = this.comfort(p)

    if (comfort < TOO_COLD) return 'cold'

    return isHot(this.now) && comfort > TOO_HOT ? 'hot' : null
  }

  /** How fast the rain is getting through to someone outdoors, in points an hour. */
  private soaking(p: Person) {
    const { sky } = this.now

    return (SOAKS[sky] ?? 0) * (1 - this.cover(p, sky))
  }

  /** Gets someone wet on a trip this many minutes long. */
  outFor(p: Person, minutes: number) {
    p.wet = clamp((p.wet ?? 0) + (this.soaking(p) * minutes) / 60, 0, 100)
  }

  /** Ten minutes of weather. */
  live(p: Person) {
    if (this.city.ageOf(p) < 3 || inWater(p)) return

    const before = p.wet ?? 0
    const soaks = isCovered(p.place) ? 0 : this.soaking(p)
    const change = soaks || -(isOutdoors(p.place) ? DRIES.outdoors : DRIES.indoors)

    p.wet = clamp(before + change / 6, 0, 100)
    if (before < SOAKED && p.wet >= SOAKED) this.city.remember(p, 'I got soaked to the skin.', 3)

    const exposure = this.exposure(p)

    if (!exposure) return

    p.needs.calm = clamp(p.needs.calm - MISERY[exposure] / 6, 0, 100)
    if (p.doing.what === 'work') p.needs.rest = clamp(p.needs.rest - 1.5 / 6, 0, 100)
    if (isOutdoors(p.place) && !p.alone && this.comfort(p) < FREEZING) p.health = clamp(p.health - 0.8 / 6, 1, 100)
  }

  /** Whether the weather is bad enough to send someone with nowhere to be back home. */
  drivesIn(p: Person) {
    if (!['idle', 'play'].includes(p.doing.what) || p.alone || !isOutdoors(p.place) || isOutdoors(p.home)) return false

    return this.now.sky === 'storm' || this.exposure(p) !== null
  }

  /** How much a day like this makes people want to be outside. An ordinary day is 1. */
  appeal() {
    const { now } = this
    const feels = feelsLike(now)
    const mild = feels <= 5 ? 0.5 : feels >= 15 ? 1.3 : 1

    return mild * { clear: 1.2, cloudy: 1, windy: 0.7, rain: 0.25, storm: 0.02, snow: 1 }[now.sky]
  }

  /** How hard the cold is on anyone sleeping rough. An ordinary night is 1. */
  harshness() {
    const feels = feelsLike(this.now)

    return feels <= 5 ? 1.5 : feels >= 15 ? 0.5 : 1
  }

  season() {
    return seasonOf(this.city.state.time)
  }

  /** What the next half day is like. Only people who plan ahead know about the rain that hasn't started. */
  ahead(plans: boolean) {
    const { time } = this.city.state
    const all = [this.now, this.at(time + 360)]

    return {
      feels: (feelsLike(all[0]!) + feelsLike(all[1]!)) / 2,
      wet: (plans ? all : all.slice(0, 1)).some(isWet),
    }
  }
}
