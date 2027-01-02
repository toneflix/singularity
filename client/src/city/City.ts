import { BEHIND, BUILDINGS, hourOf, isHot, isWet, type PersonGlance, type PlaceId, type Weather } from '@singularity/shared'
import {
  type Box3,
  Mesh,
  NoToneMapping,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { Eye } from './Eye.ts'
import type { LastView } from './lastView.ts'
import { Falling } from './Falling.ts'
import { Indoors, type Front, type Peek } from './home/Indoors.ts'
import { levelOf } from './home/plan.ts'
import { Shade } from './Shade.ts'
import { shapeOf } from './shape.ts'
import { pinOf } from './standing.ts'
import type { StreetLife } from './StreetLife.ts'
import { air, heavens, picture, shadow, surface, water } from './surface.ts'
import type { Town } from './town/builder.worker.ts'
import { tallAt, type Ground } from './town/ground.ts'
import { partOf } from './town/homes.ts'
import { WATER } from './town/shape.ts'
import { FILES, Troupe } from './Troupe.ts'

/** Further than this many metres, windows lose their frames and roofs their tiles. */
const DETAILED = 110

/** Closer than this many metres, shade is drawn afresh all the time, so its edges are sharp. */
const CLOSE = 60

/** Everything the sun has to see to shade the whole city. */
const WHOLE = { middle: new Vector3(0, 0, -88), reach: 262 }

/** Frames slower than this many milliseconds make the picture less sharp, and faster ones sharpen it again. */
const SLOW = 27
const FAST = 15
const SHARPEST = 2
const SOFTEST = 0.8

/** How far below a name someone's chest is, how finely to look for walls in the way, and higher than any roof, in metres. */
const CHEST = 1.5
const SIGHT_STEP = 0.8
const TALLEST = 64

/** The town and every file of figures. */
const PARTS = 1 + FILES.length

/** How many pictures to draw with everything in place before anyone sees them. */
const REHEARSALS = 2

/** Long enough for everyone at home to get where they're going, in seconds. */
const AT_ONCE = 60

/** What the city says while it's getting ready. */
export interface Opening {
  /** How much has arrived, from 0 to 1. */
  progress: (share: number) => void
  ready: () => void
  failed: () => void
}

/** Everything that goes round and round starts again after this many seconds. */
const OVER = 3960

/** What the city looks like at the moment. */
export interface Moment {
  time: number
  weather: Weather
  /** The server's clock, in milliseconds. */
  clock: number
}

/** 0 is full day, 1 is full night, with an hour or two of dusk and dawn between. */
export function darkness(time: number) {
  const h = hourOf(time) + (time % 60) / 60

  if (h < 5 || h >= 21) return 1
  if (h < 7) return (7 - h) / 2
  if (h >= 19) return (h - 19) / 2

  return 0
}

/** Saltmere in 3D, drawn onto a canvas. */
export class City {
  readonly eye: Eye
  /** The building that's open, and everyone at home in it. */
  readonly indoors: Indoors
  /** Called after every picture, so names can follow the people they belong to. */
  after: () => void = () => {}
  /** Called when the view comes close to a building people live in, and when it goes away again. */
  peeked: (peek: Peek | null) => void = () => {}
  private readonly pen: WebGLRenderer
  private readonly scene = new Scene()
  private readonly cityShades = new Scene()
  private readonly moverShades = new Scene()
  private readonly cityShade: Shade
  private readonly moverShade: Shade
  private readonly parts: { mesh: Mesh; reach: Box3; far: number; all: number }[] = []
  private readonly fronts = new Map<string, Front>()
  private readonly falling: Falling
  private readonly builder: Worker
  private ground: Ground | null = null
  private troupe: Troupe | null = null
  private people: readonly PersonGlance[] = []
  private travelling: ReadonlySet<string> = new Set()
  private spots: Record<string, number> = {}
  private frame = 0
  private last = performance.now()
  private sharp = Math.min(devicePixelRatio, SHARPEST)
  private pace = { spent: 0, frames: 0 }
  private over = false
  private settled = false
  private arrived = 0
  private rehearsed = 0

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly life: StreetLife,
    private readonly now: () => Moment,
    private readonly still: boolean,
    start: PlaceId,
    private readonly opening: Opening,
  ) {
    const at = pinOf(start)
    const roomy = !matchMedia('(pointer: coarse)').matches

    this.eye = new Eye(at.x, at.z)
    this.pen = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.pen.toneMapping = NoToneMapping
    this.pen.outputColorSpace = 'srgb-linear'
    this.pen.autoClear = false
    this.cityShade = new Shade(roomy ? 4096 : 2048)
    this.moverShade = new Shade(roomy ? 2048 : 1024)
    this.falling = new Falling(roomy ? 1 : 0.6)
    this.indoors = new Indoors(this.scene, this.moverShades, this.fronts)
    this.indoors.changed = (peek) => {
      this.eye.lookInto(peek && peek.floor !== null ? levelOf(peek.floor) : null)
      this.peeked(peek)
    }
    this.setting()

    this.builder = new Worker(new URL('./town/builder.worker.ts', import.meta.url), { type: 'module' })
    this.builder.onmessage = ({ data }: MessageEvent<Town>) => {
      this.raise(data)
      this.arrive()
    }
    this.builder.onerror = opening.failed

    Troupe.gather(this.scene, this.moverShades, () => this.arrive()).then(
      (troupe) => {
        if (this.over) return troupe.dispose()

        this.troupe = troupe
        this.cast()
      },
      () => this.over || opening.failed(),
    )

    canvas.addEventListener('webglcontextrestored', () => this.shadeCity())
    this.frame = requestAnimationFrame(this.draw)
  }

  /** Who's in the city, who's between two places, and where the others stand. */
  populate(people: readonly PersonGlance[], travelling: ReadonlySet<string>, spots: Record<string, number>) {
    this.people = people
    this.spots = spots
    this.travelling = travelling
    this.cast()
  }

  /** Goes back to how the handler left things. */
  resume({ view, inside }: LastView) {
    this.eye.jump(view)
    if (inside) this.indoors.reopen(inside.building, inside.floor)
  }

  fit(width: number, height: number) {
    this.eye.fit(width, height)
  }

  headOf = (id: string) => this.indoors.headOf(id) ?? this.troupe?.headOf(id) ?? null

  /** Whether nothing tall stands between the camera and someone with their head here. */
  sees(head: Vector3) {
    if (!this.ground) return true

    const chest = head.clone().setY(head.y - CHEST)
    const from = this.eye.camera.position
    const steps = Math.ceil(chest.distanceTo(from) / SIGHT_STEP)
    const at = new Vector3()

    for (let i = 1; i < steps; i++) {
      at.lerpVectors(chest, from, i / steps)
      if (at.y > TALLEST) return true
      if (this.tall(at.x, at.z) > at.y) return false
    }

    return true
  }

  /** Where a place's name goes, over its roof. */
  above(place: PlaceId) {
    const { x, z } = pinOf(place)

    return new Vector3(x, Math.max(3.2, (this.ground ? tallAt(this.ground, x, z) : 0) + 2.5), z)
  }

  dispose() {
    this.over = true
    cancelAnimationFrame(this.frame)
    this.builder.terminate()
    this.indoors.dispose()
    this.troupe?.dispose()
    this.cityShade.dispose()
    this.moverShade.dispose()
    this.falling.dispose()
    for (const { mesh } of this.parts) mesh.geometry.dispose()

    this.pen.dispose()
  }

  /** How tall the building at a spot is, without the floors that have been taken off. */
  private readonly tall = (x: number, z: number) => {
    const { open } = this.indoors

    return open && this.indoors.covers(x, z) ? open.level : this.ground ? tallAt(this.ground, x, z) : 0
  }

  private arrive() {
    if (!this.over) this.opening.progress(++this.arrived / PARTS)
  }

  private cast() {
    this.troupe?.stand(this.people, this.travelling, this.spots, this.now().weather)
  }

  /** The sky and the sea, which don't need building. */
  private setting() {
    const sky = new Mesh(new SphereGeometry(1, 24, 16), heavens())
    const sea = new Mesh(new PlaneGeometry(3600, 1800).rotateX(-Math.PI / 2).translate(0, WATER, 912), water())

    sky.frustumCulled = false
    sky.renderOrder = -1
    this.scene.add(sky, sea, this.falling.mesh)
  }

  private raise({ blocks, ground }: Town) {
    const solid = surface()
    const dark = shadow()
    const homes = new Map(BUILDINGS.map(({ id }) => [partOf(id), id]))

    for (const block of blocks) {
      const shape = shapeOf(block)
      const mesh = new Mesh(shape, solid)
      const cast = new Mesh(shape, dark)
      const home = homes.get(block.part)

      shape.computeBoundingBox()
      this.scene.add(mesh)
      this.cityShades.add(cast)
      if (home) this.fronts.set(home, { seen: mesh, cast })
      this.parts.push({ mesh, reach: shape.boundingBox!, far: block.far, all: block.faces.length })
    }

    this.ground = ground
    air.ground.value = picture(ground.dots, ground.width, ground.height)
    this.shadeCity()
  }

  private shadeCity() {
    for (const { mesh, all } of this.parts) mesh.geometry.setDrawRange(0, all)

    this.cityShade.draw(this.pen, [this.cityShades], WHOLE.middle, WHOLE.reach)
    air.cityShade.value = this.cityShade.picture
    air.cityShadeAt.value = this.cityShade.at
    air.cityShadeDot.value.set(...this.cityShade.dot(WHOLE.reach * 2))
  }

  private readonly draw = (at: number) => {
    const { pen, eye, life } = this
    const seconds = Math.min((at - this.last) / 1000, 0.1)
    const spent = at - this.last

    this.last = at
    this.frame = requestAnimationFrame(this.draw)
    this.size()

    const { time, weather, clock } = this.now()
    const round = this.still ? 0 : ((clock - BEHIND) / 1000) % OVER

    if (this.ground) this.indoors.watch(eye.goal)
    eye.step(this.still ? 0 : seconds, this.tall)
    if (!this.still) life.step(clock)

    this.breathe(seconds, round, time, weather)
    this.falling.spare(this.indoors.open?.building)
    this.falling.step(this.still ? 0 : seconds, round, weather, eye.camera, this.canvas.height)
    this.troupe?.play(life, round, air.night.value, weather, eye.camera)
    if (this.troupe) this.indoors.play(this.still ? AT_ONCE : seconds, (clock - BEHIND) / 1000, this.troupe.figures, eye.camera.position, eye.now)
    for (const { mesh, reach, far, all } of this.parts)
      mesh.geometry.setDrawRange(0, reach.distanceToPoint(eye.camera.position) < DETAILED ? all : far)

    const around = Math.min(130, Math.max(24, eye.now.far * 0.9))

    const close = eye.now.far < CLOSE

    air.closeUp.value = close ? 1 : 0
    this.moverShade.draw(pen, close ? [this.moverShades, this.cityShades] : [this.moverShades], new Vector3(eye.now.x, eye.level, eye.now.z), around)
    air.moverShade.value = this.moverShade.picture
    air.moverShadeAt.value = this.moverShade.at
    air.moverShadeDot.value.set(...this.moverShade.dot(around * 2))

    if (this.ground) {
      pen.clear()
      pen.render(this.scene, eye.camera)
    }

    this.after()
    this.keepPace(spent)
    if (this.ground && this.troupe && ++this.rehearsed === REHEARSALS) this.opening.ready()
  }

  private size() {
    const { canvas, eye } = this
    const [w, h] = [Math.round(eye.width * this.sharp), Math.round(eye.height * this.sharp)]

    if (canvas.width !== w || canvas.height !== h) this.pen.setSize(w, h, false)
  }

  /** Lets the light and the weather change gently. */
  private breathe(seconds: number, clock: number, time: number, weather: Weather) {
    const share = this.settled ? 1 - Math.exp(-seconds * 0.9) : 1
    const { sky } = weather
    const ease = (to: { value: number }, goal: number) => (to.value += (goal - to.value) * share)

    this.settled = true
    air.clock.value = clock
    ease(air.night, darkness(time))
    ease(air.cloud, { clear: 0, windy: 0.3, cloudy: 0.7, snow: 0.75, rain: 0.9, storm: 1 }[sky])
    ease(air.wet, isWet(weather) && sky !== 'snow' ? 1 : 0)
    ease(air.snow, sky === 'snow' ? 1 : 0)
    ease(air.hot, isHot(weather) ? 1 : 0)
    ease(air.mist, { clear: 560, windy: 520, cloudy: 430, snow: 230, rain: 270, storm: 220 }[sky])

    const since = clock % 11

    air.flash.value = sky === 'storm' && !this.still && since < 0.5 ? 0.7 * (1 - since * 2) * (since > 0.15 && since < 0.22 ? 0.2 : 1) : 0
  }

  /** Draws fewer dots when the device can't keep up. */
  private keepPace(spent: number) {
    if (spent > 400 || !this.ground) return

    this.pace.spent += spent
    if (++this.pace.frames < 45) return

    const usual = this.pace.spent / this.pace.frames
    const most = Math.min(devicePixelRatio, SHARPEST)

    this.pace = { spent: 0, frames: 0 }
    if (usual > SLOW) this.sharp = Math.max(Math.min(SOFTEST, most), this.sharp * 0.85)
    else if (usual < FAST) this.sharp = Math.min(most, this.sharp * 1.1)
  }
}
