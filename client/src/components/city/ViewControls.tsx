import { Icon } from '../ui/icons.tsx'

/** How much one press turns the city, in radians. */
const TURN = Math.PI / 4

const ZOOM = 1.5

/** A round pad that zooms and turns the view. */
export function ViewControls({ onZoom, onTurn }: { onZoom: (times: number) => void; onTurn: (by: number) => void }) {
  return (
    <div className="view" role="group" aria-label="View controls">
      <button type="button" aria-label="Zoom in" onClick={() => onZoom(ZOOM)}>
        <Icon name="plus" size={18} />
      </button>
      <button type="button" aria-label="Turn left" onClick={() => onTurn(-TURN)}>
        <Icon name="turnl" size={20} />
      </button>
      <button type="button" aria-label="Turn right" onClick={() => onTurn(TURN)}>
        <Icon name="turnr" size={20} />
      </button>
      <button type="button" aria-label="Zoom out" onClick={() => onZoom(1 / ZOOM)}>
        <Icon name="minus" size={18} />
      </button>
    </div>
  )
}
