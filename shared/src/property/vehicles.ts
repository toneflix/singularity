import type { Property } from './property.ts'

/** One maker's version of a vehicle. */
export interface Make {
  brand: string
  colours: readonly string[]
  price: number
  /** For a day. */
  rent: number
  /** How many times faster than walking it is. */
  speed: number
  /** How often it breaks down, where 1 is ordinary. */
  trouble: number
}

export interface VehicleModel {
  name: string
  /** Where it goes, and where it's sold and hired out. */
  on: 'land' | 'water'
  /** How old someone has to be to use it. */
  from: number
  /** Whether it keeps the rain off. */
  roof: boolean
  /** What using it adds to someone's standing. */
  pride: number
  /** What it costs each week, as a share of its value. */
  upkeep: number
  /** False for a vehicle that only comes with a job. */
  sold: boolean
  /** Cheapest first. */
  makes: readonly Make[]
}

const make = (brand: string, colours: string[], price: number, rent: number, speed: number, trouble: number): Make => ({
  brand,
  colours,
  price,
  rent,
  speed,
  trouble,
})

const UPKEEP = 0.02

export const VEHICLES = {
  bicycle: {
    name: 'bicycle',
    on: 'land',
    from: 5,
    roof: false,
    pride: 0,
    upkeep: 0,
    sold: true,
    makes: [
      make('Tafi', ['yellow'], 120, 5, 3, 1),
      make('Solafe', ['teal'], 150, 6, 3, 0.5),
      make('Sauri', ['red'], 190, 8, 4, 1.6),
    ],
  },
  scooter: {
    name: 'scooter',
    on: 'land',
    from: 18,
    roof: false,
    pride: 1,
    upkeep: UPKEEP,
    sold: true,
    makes: [
      make('Tafi', ['red'], 450, 18, 6, 1),
      make('Ijeva', ['yellow'], 520, 20, 5.5, 0.4),
      make('Sauri', ['teal'], 620, 24, 7.5, 1.6),
    ],
  },
  runabout: {
    name: 'car',
    on: 'land',
    from: 18,
    roof: true,
    pride: 3,
    upkeep: UPKEEP,
    sold: true,
    makes: [
      make('Solafe', ['teal'], 1400, 50, 7.5, 1),
      make('Ijeva', ['red'], 1550, 55, 8, 0.4),
      make('Sauri', ['blue'], 1900, 68, 10, 1.6),
    ],
  },
  tourer: {
    name: 'open-top car',
    on: 'land',
    from: 18,
    roof: true,
    pride: 6,
    upkeep: UPKEEP,
    sold: true,
    makes: [
      make('Solafe', ['cream'], 2900, 95, 9, 1),
      make('Ijeva', ['blue'], 3200, 105, 9, 0.4),
      make('Sauri', ['red'], 3700, 125, 12, 1.6),
    ],
  },
  taxi: {
    name: 'taxi',
    on: 'land',
    from: 18,
    roof: true,
    pride: 0,
    upkeep: 0,
    sold: false,
    makes: [make('Ijeva', ['yellow'], 1400, 0, 8, 1)],
  },
  motorboat: {
    name: 'motorboat',
    on: 'water',
    from: 18,
    roof: false,
    pride: 2,
    upkeep: UPKEEP,
    sold: true,
    makes: [make('Ruwa', ['white', 'blue'], 800, 30, 1, 1), make('Olavela', ['red'], 980, 36, 1, 0.5)],
  },
  sailboat: {
    name: 'sailing boat',
    on: 'water',
    from: 18,
    roof: false,
    pride: 5,
    upkeep: UPKEEP,
    sold: true,
    makes: [make('Ruwa', ['red'], 1650, 56, 1, 1.2), make('Olavela', ['white', 'teal'], 1900, 65, 1, 0.5)],
  },
} as const satisfies Record<string, VehicleModel>

export type VehicleModelId = keyof typeof VEHICLES

export const vehicleModel = (id: VehicleModelId): VehicleModel => VEHICLES[id]

/** Every maker uses its own colours, so the colour says who made it. */
export function makeOf({ model, colour }: Riding): Make {
  const { makes } = vehicleModel(model)

  return makes.find((m) => m.colours.includes(colour)) ?? makes[0]!
}

/** What the cheapest new one costs. */
export const priceFrom = (id: VehicleModelId) => vehicleModel(id).makes[0]!.price

/** "a scooter", "an open-top car". */
export function aVehicle(id: VehicleModelId) {
  const { name } = vehicleModel(id)

  return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`
}

/** How often a make breaks down, in words. */
export function troubleText({ trouble }: Make) {
  if (trouble <= 0.5) return 'Hardly ever breaks down'

  return trouble >= 1.5 ? 'Breaks down a lot' : 'Breaks down now and then'
}

/** What a second-hand vehicle is worth, as a share of a new one. */
export const SECOND_HAND = 0.7

export interface Vehicle extends Property {
  kind: 'vehicle'
  model: VehicleModelId
  colour: string
  /** When today's hire runs out, or null when it isn't hired. */
  until: number | null
  used: boolean
  /** What it'll cost to fix, or 0 when it runs. */
  repair: number
}

/** A vehicle as anyone can see it. */
export interface VehicleView {
  id: string
  name: string
  model: VehicleModelId
  colour: string
  owner: { id: string; name: string }
  user: { id: string; name: string } | null
  hired: boolean
  /** Whether someone could hire it right now. */
  free: boolean
  rent: number
  asking: number | null
  used: boolean
  broken: boolean
}

/** What someone is getting about in. */
export interface Riding {
  model: VehicleModelId
  colour: string
}
