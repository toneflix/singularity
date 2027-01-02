interface Place {
  name: string
  x: number
  y: number
  home: boolean
  outdoors?: boolean
  covered?: boolean
}

/** `x` and `y` say roughly how far apart places are, which is what taxis charge by. Doors are in `streets.ts`. */
export const PLACES = {
  harbour_row: { name: 'Harbour Row', x: 1330, y: 660, home: true },
  mill_street: { name: 'Mill Street', x: 330, y: 480, home: true },
  hill_flats: { name: 'the Hill Flats', x: 1060, y: 330, home: true },
  bakery: { name: 'Ada’s bakery stall', x: 685, y: 575, home: false, outdoors: true, covered: true },
  grocer: { name: 'Bram’s grocery', x: 905, y: 485, home: false },
  square: { name: 'Market Square', x: 835, y: 595, home: false, outdoors: true },
  docks: { name: 'the docks', x: 450, y: 745, home: false, outdoors: true },
  power: { name: 'the power station', x: 1490, y: 330, home: false },
  waterworks: { name: 'the water works', x: 170, y: 270, home: false },
  clinic: { name: 'the clinic', x: 1020, y: 500, home: false },
  hall: { name: 'City Hall', x: 730, y: 315, home: false },
  school: { name: 'the school', x: 640, y: 420, home: false },
  bar: { name: 'the Anchor', x: 1250, y: 700, home: false },
  chapel: { name: 'the Velonian chapel', x: 1690, y: 560, home: false },
  pier: { name: 'the pier', x: 925, y: 850, home: false, outdoors: true },
  beach: { name: 'Okun Beach', x: 1205, y: 872, home: false, outdoors: true },
  showroom: { name: 'the Rueda showroom', x: 130, y: 470, home: false },
  boatyard: { name: 'the boatyard', x: 1470, y: 905, home: false, outdoors: true },
  sea: { name: 'the open water', x: 640, y: 950, home: false, outdoors: true },
  station: { name: 'the tram stop', x: 495, y: 595, home: false, outdoors: true, covered: true },
} as const satisfies Record<string, Place>

export type PlaceId = keyof typeof PLACES

const place = (id: PlaceId): Place => PLACES[id]

/** Whether the weather reaches people here. */
export const isOutdoors = (id: PlaceId) => place(id).outdoors ?? false

/** Whether there's a roof to keep the rain off, even if it's outdoors. */
export const isCovered = (id: PlaceId) => !isOutdoors(id) || (place(id).covered ?? false)
