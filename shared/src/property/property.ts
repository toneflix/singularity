import type { PlaceId } from '../city/places.ts'

/** Everything that can be owned and lent out for rent. New kinds get their own list of models. */
export type PropertyKind = 'home' | 'vehicle'

/** What every model of every kind has. */
export interface Model {
  name: string
  about: string
  /** What it sells for when new, in handsels. */
  price: number
  /** The usual rent. A home is rented by the week, and a vehicle by the day. */
  rent: number
}

export interface HomeModel extends Model {
  /** How many people it sleeps before it feels crowded. */
  beds: number
  /** From 0, a bed in a shared room, to 4. */
  comfort: number
}

export const HOMES = {
  studio: { name: 'studio', about: 'One room and a good lock', price: 800, rent: 90, beds: 1, comfort: 1 },
  flat: { name: 'flat', about: 'A bedroom, and a kitchen of its own', price: 1500, rent: 140, beds: 2, comfort: 2 },
  family: {
    name: 'family flat',
    about: 'Room for children and their noise',
    price: 2200,
    rent: 190,
    beds: 4,
    comfort: 3,
  },
  house: { name: 'house', about: 'Four floors, and a front door', price: 3400, rent: 260, beds: 5, comfort: 4 },
} as const satisfies Record<string, HomeModel>

export type HomeModelId = keyof typeof HOMES

/** What a bed in a shared room costs a week. */
export const SHARED_ROOM = 50

/** The owner when nobody in particular is. */
export const CITY_OWNER = 'city'

export interface Property {
  id: string
  kind: PropertyKind
  name: string
  place: PlaceId
  /** Someone's id, or `CITY_OWNER`. */
  owner: string
  /** Who has the use of it, whether they rent it or own it. */
  user: string | null
  /** What the user pays each time rent is due, unless they own it. */
  rent: number
  /** What it's for sale for, or null. */
  asking: number | null
  /** One of the city's cheap ones, which are never sold. */
  kept: boolean
  /** When the user, rent or price last changed. */
  since: number
}

export interface Home extends Property {
  kind: 'home'
  model: HomeModelId
}

/** A home as anyone can see it. */
export interface HomeView {
  id: string
  name: string
  place: PlaceId
  model: HomeModelId
  owner: { id: string; name: string }
  residents: { id: string; name: string }[]
  rent: number
  asking: number | null
  kept: boolean
}
