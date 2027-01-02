import type { Riding } from '@singularity/shared'

export const VehiclePicture = ({ model, colour, size = 72 }: Riding & { size?: number }) => (
  <img
    className="vehicle"
    src={`/art/vehicles/${model}-${colour}.webp`}
    alt=""
    width={size}
    height={Math.round((size * 208) / 240)}
    draggable={false}
  />
)
