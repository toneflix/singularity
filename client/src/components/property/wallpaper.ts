const WALLS = ['#f3d9c0', '#cfe3d6', '#f6e3a8', '#d5dcf2', '#f2cfd0', '#ece6da']

/** Every home has its own wall colours. */
export const wallOf = (home: string, room: number) =>
  WALLS[([...home].reduce((sum, c) => sum + c.charCodeAt(0), 0) + room) % WALLS.length]!
