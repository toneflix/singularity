import { PerspectiveCamera, Vector3 } from 'three'

/** Where someone watches the city from: a spot on the ground, and how far off, which way round and how high up. */
export interface View {
  x: number
  z: number
  far: number
  /** Which way round, in radians. At 0 the hills are at the top. */
  turn: number
  /** How high up, in radians. 0 is level with the ground. */
  tilt: number
}

const NEAREST = 11
const FURTHEST = 260
const LOWEST = 0.2
const HIGHEST = 1.48

/** The lowest it goes to look into a room, so the buildings opposite aren't in the way. */
const LOWEST_INDOORS = 0.66

/** How far the view can go before there's nothing left to see. */
const EDGE = { west: -200, east: 200, north: -210, south: 62 }

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** The shortest way round from one direction to another. */
const around = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** Moves over the city like a camera on a crane. */
export class Eye {
  readonly camera = new PerspectiveCamera(32, 1, 0.5, 1900)
  goal: View
  now: View
  width = 1
  height = 1
  /** How many pixels on the right are covered by something else. */
  covered = 0
  /** How high up the room it's looking into is, or null when it's looking at the street. */
  private room: number | null = null
  private aside = 0
  private high = 0

  constructor(x: number, z: number) {
    this.goal = { x, z, far: 120, turn: 0.36, tilt: 0.56 }
    this.now = { ...this.goal }
  }

  fit(width: number, height: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.camera.aspect = this.width / this.height
    this.camera.fov = this.camera.aspect < 1 ? 44 : 32
  }

  /** Changes where it's going, without leaving the city. */
  aim(change: Partial<View>) {
    const v = { ...this.goal, ...change }

    this.goal = {
      x: clamp(v.x, EDGE.west, EDGE.east),
      z: clamp(v.z, EDGE.north, EDGE.south),
      far: clamp(v.far, NEAREST, FURTHEST),
      turn: v.turn,
      tilt: clamp(v.tilt, this.room === null ? LOWEST : LOWEST_INDOORS, HIGHEST),
    }
  }

  /** Goes straight to a view, without easing. */
  jump(to: View) {
    this.aim(to)
    this.now = { ...this.goal }
  }

  /** Rises to look into a room this high up, or comes back down to the street. */
  lookInto(room: number | null) {
    this.room = room
    this.aim({})
  }

  /** How high up it's looking, in metres. */
  get level() {
    return this.high
  }

  /** Slides the ground along with a finger. */
  drag(from: { x: number; y: number }, to: { x: number; y: number }) {
    const [a, b] = [this.ground(from.x, from.y), this.ground(to.x, to.y)]
    const [dx, dz] = [a.x - b.x, a.z - b.z]
    const most = this.goal.far * 0.5
    const long = Math.hypot(dx, dz)
    const share = long > most ? most / long : 1

    this.aim({ x: this.goal.x + dx * share, z: this.goal.z + dz * share })
  }

  /** Goes across the screen, and towards whoever's looking. Both are in metres. */
  slide(right: number, down: number) {
    const [cos, sin] = [Math.cos(this.goal.turn), Math.sin(this.goal.turn)]

    this.aim({ x: this.goal.x + right * cos + down * sin, z: this.goal.z - right * sin + down * cos })
  }

  /** Comes closer or goes further away, towards a spot on the screen. */
  zoom(by: number, x = this.width / 2, y = this.height / 2) {
    const { far, x: gx, z: gz } = this.goal
    const next = clamp(far / by, NEAREST, FURTHEST)
    const on = this.ground(x, y)
    const share = clamp(1 - next / far, -0.5, 0.5)
    const reach = Math.min(1, (far * 1.2) / (Math.hypot(on.x - gx, on.z - gz) || 1))

    this.aim({ far: next, x: gx + (on.x - gx) * share * reach, z: gz + (on.z - gz) * share * reach })
  }

  /** Goes around the middle of the screen, and up or down. */
  swing(turn: number, tilt = 0) {
    this.aim({ turn: this.goal.turn + turn, tilt: this.goal.tilt + tilt })
  }

  /** Eases towards where it's going. `tall` says how high the building at a spot is, so it's never inside one. */
  step(seconds: number, tall: (x: number, z: number) => number) {
    const share = seconds ? 1 - Math.exp(-seconds * 11) : 1
    const { now, goal } = this

    for (const k of ['x', 'z', 'far', 'tilt'] as const) now[k] += (goal[k] - now[k]) * share
    now.turn += around(now.turn, goal.turn) * share
    this.high += ((this.room ?? 0) - this.high) * (seconds ? 1 - Math.exp(-seconds * 5) : 1)
    this.aside += (this.covered - this.aside) * share

    const { camera } = this
    const flat = Math.cos(now.tilt) * now.far
    const [x, z] = [now.x + Math.sin(now.turn) * flat, now.z + Math.cos(now.turn) * flat]
    const roof = Math.max(...[-3, 0, 3].flatMap((a) => [-3, 0, 3].map((b) => tall(x + a, z + b))))

    camera.position.set(x, Math.max(this.high + 1.4 + Math.sin(now.tilt) * now.far, roof && roof + 2), z)
    camera.lookAt(now.x, this.high + 1.4, now.z)
    camera.near = Math.max(0.5, now.far * 0.02)
    camera.setViewOffset(this.width, this.height, this.aside / 2, 0, this.width, this.height)

    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  /** The spot on the ground, or on the floor of a room, under a spot on the screen. Anything in the sky counts as far away. */
  ground(x: number, y: number) {
    const way = new Vector3((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize()
    const far = (this.camera.position.y - this.high) / Math.max(-way.y, 0.08)

    return { x: this.camera.position.x + way.x * far, z: this.camera.position.z + way.z * far }
  }

  /** Where something in the city is on the screen, or null when it's out of view. */
  screen(at: Vector3) {
    const far = at.distanceTo(this.camera.position)
    const on = at.clone().project(this.camera)

    if (on.z > 1 || Math.abs(on.x) > 1.3 || Math.abs(on.y) > 1.3) return null

    return { x: ((on.x + 1) / 2) * this.width, y: ((1 - on.y) / 2) * this.height, far }
  }

  /** Whether it has got to where it was going. */
  get rested() {
    const { now, goal } = this

    return (
      Math.hypot(goal.x - now.x, goal.z - now.z) < goal.far * 0.004 &&
      Math.abs(goal.far - now.far) < goal.far * 0.004 &&
      Math.abs(around(now.turn, goal.turn)) < 0.004
    )
  }
}
