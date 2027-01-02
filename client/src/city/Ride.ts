import { VEHICLES, makeOf, type VehicleModelId } from '@singularity/shared'
import { Group, Mesh, PlaneGeometry, type BufferGeometry } from 'three'
import type { Visible } from './Doll.ts'
import type { Figure } from './Figures.ts'
import { haze, shadow, surface } from './surface.ts'

/** Paint on real cars, which is richer than the colours clothes come in. */
const PAINTS: Record<string, string> = {
  red: '#cf3b31',
  blue: '#2c70ad',
  teal: '#23928e',
  yellow: '#efb02e',
  white: '#e8e4da',
  cream: '#ecd9b0',
}

const GLOWS: Record<string, string> = { lamp: '#fff0c4', tail: '#ff3a22', sign: '#fff2c0' }

const SOLID = surface()
const DARK = shadow()

/** The shape of every kind of vehicle, kept so each is only put together once. */
export class Garage {
  private readonly shapes = new Map<string, BufferGeometry>()

  constructor(private readonly figure: Figure) {}

  shape(group: string, colour: string, detail: 'near' | 'far') {
    const key = `${group} ${colour} ${detail}`
    const known = this.shapes.get(key)

    if (known) return known

    const layers = Object.keys(this.figure.about.layers)
      .filter((name) => name.startsWith(`${group}.`))
      .map((name) => {
        const kind = name.slice(group.length + 1)

        return {
          name,
          colour: kind === 'paint' ? PAINTS[colour] : undefined,
          glow: kind === 'glass' && group === 'tram' ? '#ffe0a0' : GLOWS[kind],
        }
      })
    const made = this.figure.join(layers, detail)

    this.shapes.set(key, made)

    return made
  }

  dispose() {
    for (const shape of this.shapes.values()) shape.dispose()
  }
}

/** Every maker has its own shape of each vehicle, apart from the city's taxis. */
export const shapeOf = (model: VehicleModelId, colour: string) =>
  VEHICLES[model].sold ? `${model}-${makeOf({ model, colour }).brand.toLowerCase()}` : model

/** Flat on the ground, starting where the vehicle ends and reaching out along x. */
const trail = (long: number, wide: number) => new PlaneGeometry(long, wide).rotateX(-Math.PI / 2).translate(long / 2, 0, 0)

const WAKE = trail(9, 4.2).rotateY(Math.PI)
const BEAM = trail(10, 5)

/** A bike, a car, a boat or the tram. */
export class Ride implements Visible {
  readonly root = new Group()
  readonly shade = new Group()
  private readonly shown = { value: 1 }
  private readonly fading = surface({ shown: this.shown })
  private readonly shape: string
  private readonly body: Mesh
  private readonly doors: { slab: Group; inside: Mesh; side: number }[] = []
  private readonly trail: Mesh | null = null

  constructor(
    private readonly garage: Garage,
    model: string,
    private readonly colour = '',
  ) {
    this.shape = Object.hasOwn(VEHICLES, model) ? shapeOf(model as VehicleModelId, colour) : model
    this.body = new Mesh(garage.shape(this.shape, colour, 'near'), SOLID)
    this.root.add(this.body)
    this.shade.add(new Mesh(garage.shape(this.shape, colour, 'far'), DARK))

    if (/boat/.test(model)) this.trail = new Mesh(WAKE, haze('#ffffff', 'wake'))
    else if (model !== 'bicycle' && model !== 'tram') this.trail = new Mesh(BEAM, haze('#ffd896', 'beam'))

    if (this.trail) {
      this.trail.position.fromArray(/boat/.test(model) ? [-0.6, 0.38, 0] : [1.9, 0.07, 0])
      this.trail.visible = false
      this.trail.renderOrder = 2
      this.root.add(this.trail)
    }

    if (/runabout|taxi|tourer/.test(model))
      for (const [name, side] of [
        ['right', 1],
        ['left', -1],
      ] as const) {
        const slab = new Group()
        const panel = new Mesh(garage.shape(`${model}-door-${name}`, colour, 'near'), SOLID)
        const inside = new Mesh(garage.shape(`${model}-inside-${name}`, colour, 'near'), SOLID)

        slab.position.set(0.56, 0, side * 0.87)
        panel.position.set(-0.56, 0, side * -0.87)
        slab.add(panel)
        slab.visible = inside.visible = false
        this.root.add(slab, inside)
        this.doors.push({ slab, inside, side })
      }
  }

  put(x: number, y: number, z: number, way: { x: number; z: number }, scale: number) {
    for (const group of [this.root, this.shade]) {
      group.position.set(x, y, z)
      group.rotation.y = Math.atan2(-way.z, way.x)
      group.scale.setScalar(scale)
    }
  }

  /** Rocks a boat on the waves. */
  rock(roll: number, pitch: number) {
    this.root.rotation.x = roll
    this.root.rotation.z = pitch
  }

  /** Opens the door on the side nearest the sea, from 0 for shut to 1 for wide open. */
  open(share: number) {
    const near = Math.cos(this.root.rotation.y) > 0 ? 1 : -1

    for (const { slab, inside, side } of this.doors) {
      const mine = side === near && share > 0.01

      slab.visible = inside.visible = mine
      slab.rotation.y = side * share * 1.15
    }
  }

  /** Shows a wake behind a boat, or lights in front of a car. */
  going(strength: number) {
    if (!this.trail) return

    this.trail.visible = strength > 0.02
    ;(this.trail.material as ReturnType<typeof haze>).uniforms.strength!.value = strength
  }

  detail(near: boolean) {
    this.body.geometry = this.garage.shape(this.shape, this.colour, near ? 'near' : 'far')
  }

  fade(shown: number) {
    this.shown.value = shown
    this.root.visible = this.shade.visible = shown > 0.01
    this.body.material = shown < 1 ? this.fading : SOLID
  }

  dispose() {
    this.fading.dispose()
    ;(this.trail?.material as { dispose(): void } | undefined)?.dispose()
  }
}
