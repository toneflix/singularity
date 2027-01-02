import { DAY, HOUR, YEAR, dayOf } from './time.ts'

export type Sky = 'clear' | 'cloudy' | 'windy' | 'rain' | 'storm' | 'snow'

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export interface Weather {
  sky: Sky
  /** In °C. */
  temperature: number
}

/** The sky can change this often. */
export const WEATHER_BLOCK = 6 * HOUR

const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter']

/** How cold the wind makes it feel, in °C. */
const CHILL: Record<Sky, number> = { clear: 0, cloudy: 0, windy: 3, rain: 1, storm: 4, snow: 1 }

const HOT = 25
const COLD = 5
const FREEZING = 2

/** A number from 0 to 1 that's always the same for the same seed and step. */
function chance(seed: number, step: number, salt: number) {
  let h = Math.imul(seed ^ Math.imul(step, 374761393), 668265263) ^ Math.imul(salt, 2246822519)

  h = Math.imul(h ^ (h >>> 15), 2246822519)
  h = Math.imul(h ^ (h >>> 13), 3266489917)

  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Each season is three game days. The world begins in spring. */
export const seasonOf = (t: number) => SEASONS[Math.floor((t % YEAR) / (YEAR / 4))]!

/** How grey a stretch of weather is, from 0 to 1. Most days have a mood that lasts. */
function gloom(seed: number, t: number) {
  const block = Math.floor(t / WEATHER_BLOCK)
  const day = chance(seed, Math.floor(t / DAY), 1)

  return day * 0.5 + chance(seed, block, 2) * 0.5
}

function warmth(seed: number, t: number) {
  const coldest = YEAR * 0.875
  const day = t / DAY
  const from = chance(seed, Math.floor(day), 3)
  const to = chance(seed, Math.floor(day) + 1, 3)
  const spell = (from + (to - from) * (day % 1) - 0.5) * 9
  const year = 13 - 9 * Math.cos(((t - coldest) / YEAR) * 2 * Math.PI)

  return year + spell + 3.5 * Math.cos(((t - 15 * HOUR) / DAY) * 2 * Math.PI)
}

/** The weather at any moment, past or future. It only depends on the seed and the clock. */
export function weatherAt(seed: number, t: number): Weather {
  const season = seasonOf(t)
  const wetter = season === 'summer' ? -0.08 : season === 'spring' ? 0 : 0.05
  const grey = gloom(seed, t) + wetter
  const warm = warmth(seed, t)

  const sky: Sky =
    grey > 0.88
      ? 'storm'
      : grey > 0.62
        ? warm - 2 <= FREEZING
          ? 'snow'
          : 'rain'
        : grey > 0.52
          ? 'windy'
          : grey > 0.38
            ? 'cloudy'
            : 'clear'

  const shift = sky === 'clear' ? 2 : sky === 'rain' || sky === 'snow' ? -2 : sky === 'storm' ? -3 : 0

  return { sky, temperature: Math.round(warm + shift) }
}

/** How warm it feels outside, in °C. */
export const feelsLike = ({ sky, temperature }: Weather) => temperature - CHILL[sky]

export const isWet = ({ sky }: Weather) => sky === 'rain' || sky === 'storm' || sky === 'snow'

export const isHot = (w: Weather) => feelsLike(w) >= HOT

export const isCold = (w: Weather) => feelsLike(w) <= COLD

const WORDS: Record<Sky, string> = {
  clear: 'clear',
  cloudy: 'cloudy',
  windy: 'windy',
  rain: 'raining',
  storm: 'stormy',
  snow: 'snowing',
}

/** "raining and cold", "clear and hot". */
export function weatherWords(w: Weather) {
  const feel = isHot(w) ? ' and hot' : isCold(w) && w.sky !== 'snow' ? ' and cold' : ''

  return WORDS[w.sky] + feel
}

/** What someone outside is going through. */
export type Exposure = 'cold' | 'soaked' | 'hot'

export interface Outlook extends Weather {
  at: number
}

/** The next changes worth knowing about: later today and the middle of the days after. */
export function outlook(seed: number, t: number): Outlook[] {
  const tomorrow = dayOf(t) * DAY
  const later = t + WEATHER_BLOCK

  return [...(later < tomorrow ? [later] : []), tomorrow + 12 * HOUR, tomorrow + 36 * HOUR].map((at) => ({
    at,
    ...weatherAt(seed, at),
  }))
}
