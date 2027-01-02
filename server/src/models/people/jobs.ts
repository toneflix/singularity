import type { PlaceId, Skill } from '@singularity/shared'
import type { JobId } from '../game/world.ts'

export interface Job {
  title: string
  place: PlaceId
  from: number
  to: number
  /** Handsels a day, paid by `payer` when the shift ends. */
  wage: number
  payer: string
  doing: string
  /** The city can't do without it, so a newcomer arrives if it stays empty. */
  critical: boolean
}

/** Which work suits each skill, best first. */
export const SUITS: Record<Skill, JobId[]> = {
  lifting: ['docker', 'foreman'],
  fixing: ['engineer', 'water'],
  caring: ['nurse', 'teacher'],
  selling: ['grocer', 'barkeep', 'baker', 'seller'],
  numbers: ['clerk', 'officer'],
  moving: ['courier', 'tram', 'taxi'],
}

export const JOBS: Record<JobId, Job> = {
  baker: {
    title: 'baker',
    place: 'bakery',
    from: 7,
    to: 15,
    wage: 90,
    payer: 'shop:bakery',
    doing: 'Selling bread at the stall',
    critical: true,
  },
  grocer: {
    title: 'grocer',
    place: 'grocer',
    from: 8,
    to: 17,
    wage: 90,
    payer: 'shop:grocer',
    doing: 'Minding the shop',
    critical: true,
  },
  barkeep: {
    title: 'barkeeper',
    place: 'bar',
    from: 15,
    to: 23,
    wage: 85,
    payer: 'shop:bar',
    doing: 'Pouring drinks at the Anchor',
    critical: true,
  },
  docker: {
    title: 'docker',
    place: 'docks',
    from: 8,
    to: 16,
    wage: 95,
    payer: 'city',
    doing: 'Lifting crates at the docks',
    critical: false,
  },
  foreman: {
    title: 'dock foreman',
    place: 'docks',
    from: 7,
    to: 16,
    wage: 115,
    payer: 'city',
    doing: 'Running the docks',
    critical: false,
  },
  engineer: {
    title: 'power engineer',
    place: 'power',
    from: 9,
    to: 18,
    wage: 120,
    payer: 'city',
    doing: 'Keeping the lights on',
    critical: true,
  },
  water: {
    title: 'water keeper',
    place: 'waterworks',
    from: 8,
    to: 15,
    wage: 105,
    payer: 'city',
    doing: 'Checking the pumps',
    critical: true,
  },
  nurse: {
    title: 'nurse',
    place: 'clinic',
    from: 8,
    to: 17,
    wage: 110,
    payer: 'city',
    doing: 'Seeing patients',
    critical: true,
  },
  officer: {
    title: 'police officer',
    place: 'square',
    from: 9,
    to: 18,
    wage: 110,
    payer: 'city',
    doing: 'Walking the beat',
    critical: true,
  },
  teacher: {
    title: 'teacher',
    place: 'school',
    from: 8,
    to: 15,
    wage: 105,
    payer: 'city',
    doing: 'Teaching',
    critical: true,
  },
  clerk: {
    title: 'bank clerk',
    place: 'hall',
    from: 9,
    to: 16,
    wage: 110,
    payer: 'city',
    doing: 'Counting other people’s money',
    critical: false,
  },
  courier: {
    title: 'courier',
    place: 'square',
    from: 9,
    to: 16,
    wage: 90,
    payer: 'city',
    doing: 'Racing parcels across town',
    critical: false,
  },
  taxi: {
    title: 'taxi driver',
    place: 'station',
    from: 10,
    to: 20,
    wage: 50,
    payer: 'city',
    doing: 'Driving the taxi',
    critical: true,
  },
  seller: {
    title: 'salesperson',
    place: 'showroom',
    from: 9,
    to: 18,
    wage: 90,
    payer: 'city',
    doing: 'Polishing the same red car again',
    critical: true,
  },
  helper: {
    title: 'market helper',
    place: 'square',
    from: 16,
    to: 20,
    wage: 40,
    payer: 'city',
    doing: 'Stacking crates after school',
    critical: false,
  },
  tram: {
    title: 'tram driver',
    place: 'station',
    from: 7,
    to: 16,
    wage: 100,
    payer: 'city',
    doing: 'Driving the tram',
    critical: true,
  },
}
