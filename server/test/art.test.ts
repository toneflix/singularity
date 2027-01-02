import {
  CLOTHES,
  FURNITURE,
  LOOKS,
  SHELLS,
  VEHICLES,
  furnitureOf,
  garmentOf,
  type FurnitureId,
  type Slot,
  type VehicleModelId,
} from '@singularity/shared'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'

const pictures = new URL('../../client/public/art/looks/', import.meta.url)

const missing = (names: string[]) => names.filter((name) => !existsSync(new URL(`${name}.webp`, pictures)))

const kinds = (slot: Slot) => Object.keys(CLOTHES[slot])

const named = (slot: Slot) =>
  kinds(slot).map((kind) =>
    kind === 'apron' || !['top', 'bottom', 'shoes', 'jacket'].includes(slot) ? kind : `${slot}-${kind}`,
  )

it('has a picture of every garment on every face', () => {
  const faces = ['child', 'teen', 'soft', 'strong', 'eldersoft', 'elderstrong']
  const worn = (['top', 'jacket', 'hat', 'neck', 'glasses', 'bag'] as const).flatMap(named)
  const hair = LOOKS.hair.flatMap((h) => [`hair-${h}`, ...(h === 'none' ? [] : [`hathair-${h}`])])

  expect(missing(faces.flatMap((f) => [...worn, ...hair].map((x) => `${f}/${x}`)))).toEqual([])
})

it('has a picture of every garment on every body', () => {
  const worn = (['top', 'bottom', 'shoes', 'jacket', 'neck', 'bag', 'hands'] as const).flatMap(named)
  const skin = LOOKS.skin.flatMap((s) => [`skin-${s}`, `arms-${s}`])
  const bodies = LOOKS.face.flatMap((f) => LOOKS.build.map((b) => `${f}/${b}`))
  const heads = LOOKS.face.flatMap((f) => ['glasses', 'cap', 'beanie'].map((x) => `${f}/body${x}`))

  expect(missing([...bodies.flatMap((b) => [...worn, ...skin, 'soles'].map((x) => `${b}-${x}`)), ...heads])).toEqual([])
})

it('has a picture of every room, and of all furniture from every side', () => {
  const home = new URL('../home/', pictures)
  const sides = (Object.keys(FURNITURE) as FurnitureId[]).flatMap((kind) =>
    (furnitureOf(kind).hangs ? [0, 1] : [0, 1, 2, 3]).map((turn) => `${kind}-${turn}`),
  )
  const names = [...sides, ...Object.keys(SHELLS).map((room) => `room-${room}`)]
  const files = names.flatMap((name) => [`${name}.webp`, `${name}-tint.webp`])

  expect(files.filter((file) => !existsSync(new URL(file, home)))).toEqual([])
})

it('knows the name and price of everything in the shop', () => {
  for (const slot of Object.keys(CLOTHES) as Slot[])
    for (const kind of kinds(slot)) expect(garmentOf({ slot, kind, colour: 'red' }).price).toBeGreaterThan(0)
})

it('has a picture of every vehicle in every colour', () => {
  const names = Object.entries(VEHICLES).flatMap(([model, { makes }]) =>
    makes.flatMap(({ colours }) => colours.map((c) => `../vehicles/${model}-${c}`)),
  )

  expect(missing(names)).toEqual([])
})

/** The layers in one of the city's figures. */
function layersOf(name: string) {
  const file = gunzipSync(readFileSync(new URL(`../figures/${name}.figure`, pictures)))
  const { layers } = JSON.parse(file.subarray(4, 4 + file.readUInt32LE()).toString()) as { layers: object }

  return Object.keys(layers)
}

it('can dress everyone in the city in everything they own', () => {
  const worn = (['top', 'bottom', 'shoes', 'jacket', 'hat', 'bag', 'glasses'] as const).flatMap(named)
  const hair = LOOKS.hair.filter((h) => h !== 'none').map((h) => `hair-${h}`)
  const heads = LOOKS.skin.map((s) => `head-${s}`)
  const hands = ['handL', 'handR', 'gripL', 'gripR']

  for (const body of ['child', 'soft', 'strong'])
    expect(layersOf(body), body).toEqual(
      expect.arrayContaining([...worn, ...hair, ...heads, ...hands, 'skin', 'eyes', 'iris', 'scarf', 'umbrella']),
    )

  expect(layersOf('baby')).toEqual(expect.arrayContaining([...heads, 'romper', 'hair-fuzz']))
})

/** What the city calls each maker's version of a vehicle. */
function shapes(model: string) {
  const { sold, makes } = VEHICLES[model as VehicleModelId] ?? { sold: false, makes: [] }

  return sold ? makes.map(({ brand }) => `${model}-${brand.toLowerCase()}`) : [model]
}

it('has every vehicle in the city, and doors that open on every car', () => {
  const layers = layersOf('vehicles')
  const parts = [...Object.keys(VEHICLES), 'tram'].flatMap((model) => [
    ...shapes(model),
    ...(/runabout|tourer|taxi/.test(model) ? [`${model}-door-left`, `${model}-door-right`] : []),
  ])

  expect(parts.filter((part) => !layers.some((layer) => layer.startsWith(`${part}.`)))).toEqual([])
})
