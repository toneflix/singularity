import { dayOf, isNight, weatherWords, weekday, type Calendar, type CityGlance } from '@singularity/shared'
import { skyIcon } from '../../components/city/Sky.tsx'
import { Button, Sheet, number } from '../../components/ui/bits.tsx'
import { Icon } from '../../components/ui/icons.tsx'
import { capital } from '../../lib/words.ts'
import type { World } from '../../lib/world.ts'

function Forecast({ city: { weather, time } }: { city: CityGlance }) {
  return (
    <div className="card forecast">
      <Icon name={skyIcon(weather.sky, isNight(time))} size={44} />
      <div>
        <span>{capital(weather.season)} in Saltmere</span>
        <strong>
          {weather.temperature}°C, {weatherWords(weather)}
        </strong>
      </div>
      <ul>
        {weather.outlook.map((o) => (
          <li key={o.at}>
            <span>{dayOf(o.at) === dayOf(time) ? 'Later' : weekday(o.at)}</span>
            <Icon name={skyIcon(o.sky, isNight(o.at))} size={24} />
            <b>{o.temperature}°C</b>
            <span className="sr">{weatherWords(o)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CityPage({
  world,
  calendar,
  onClose,
  onHomes,
  onVehicles,
  onShop,
}: {
  world: World
  calendar: Calendar
  onClose: () => void
  onHomes: () => void
  onVehicles: () => void
  onShop: () => void
}) {
  const c = world.city!
  const share = c.ai.limit ? Math.min(100, (c.ai.used / c.ai.limit) * 100) : 0

  return (
    <Sheet title="Saltmere" onClose={onClose}>
      <Forecast city={c} />
      <div className="pair">
        <div className="card">
          <Icon name="sun" />
          <span>Day {calendar.dayOfYear(c.time)} of</span>
          <strong>{calendar.year(c.time)}</strong>
        </div>
        <div className="card">
          <Icon name="ppl" />
          <span>Living here</span>
          <strong>{number(c.living)}</strong>
        </div>
        <div className="card">
          <Icon name="bank" />
          <span>City purse</span>
          <strong>{number(c.treasury)}</strong>
        </div>
        <div className="card">
          <Icon name="wallet" />
          <span>Yours to give</span>
          <strong>{number(c.handlerCash)}</strong>
        </div>
      </div>
      <Button main icon="home" className="wide" onClick={onHomes}>
        Homes to rent and buy
      </Button>
      <Button main icon="wheels" className="wide" onClick={onVehicles}>
        Bikes, cars and boats
      </Button>
      <Button main icon="gift" className="wide" onClick={onShop}>
        Shop
      </Button>
      <p className="card">
        There will only ever be <strong>{number(c.supply)}</strong> handsels in this world.
      </p>
      <div className="card">
        <h3>Their minds</h3>
        {c.ai.provider === 'none' ? (
          <p>AI is off. Add your Cloudflare details on the server to switch it on.</p>
        ) : (
          <>
            <p className="dim">{c.ai.model}</p>
            <div className="bar" role="img" aria-label={`${Math.round(share)}% of today’s AI allowance used`}>
              <s style={{ width: `${share}%` }} />
            </div>
            <p>
              {c.ai.resting
                ? 'The free allowance is resting for now.'
                : `${number(c.ai.used)} of today’s ${number(c.ai.limit)} Neurons used.`}
            </p>
          </>
        )}
      </div>
      <p className="card">
        {c.speed === 0
          ? 'Time is paused.'
          : c.speed === 1
            ? 'A day here takes two hours, and a year takes one of your days.'
            : `Time’s running ${c.speed} times faster than normal.`}
      </p>
    </Sheet>
  )
}
