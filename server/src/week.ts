import { Calendar, DAY, clockText, weekday } from '@singularity/shared'
import { AiGateway } from './services/ai/ai.ts'
import { readConfig } from './config.ts'
import { Game } from './models/game/game.ts'
import { newCity } from './models/game/seed.ts'
import { bankOf, cashOf } from './models/game/world.ts'

/** Plays some days as fast as they'll go and prints the story. Nothing is saved: npm run week -- 7 */
const days = Number(process.argv[2] ?? 7)
const every = process.argv.includes('--all') ? 1 : 3
const cfg = readConfig(process.env)
const city = newCity('week', Number(process.argv.find((a) => a.startsWith('--seed='))?.slice(7) ?? 20261231))
const w = city.state
const calendar = new Calendar(cfg.baseYear)
const game = new Game(city, cfg, new AiGateway(cfg))
let seen = 0

for (let m = 0; m < days * DAY; m += 10) {
  game.advance(10)
  await game.settle()

  for (const e of w.events.filter((x) => x.id > seen && x.weight >= every))
    console.log(`${weekday(e.at).slice(0, 3)}, ${calendar.dateText(e.at).toLowerCase()}, ${clockText(e.at)}  ${e.title}. ${e.text}`)

  seen = Math.max(seen, w.events.at(-1)?.id ?? 0)
}

console.log(
  `\nTreasury ${city.balance('city')}, levy ${(w.levy * 100).toFixed(2)}%, every handsel accounted for: ${city.totalSupply() === w.supply}`,
)

for (const p of city.living())
  console.log(
    `${p.name.padEnd(9)} bank ${String(city.balance(bankOf(p.id))).padStart(6)}  cash ${String(city.balance(cashOf(p.id))).padStart(4)}  health ${Math.round(p.health)}  food ${Math.round(p.needs.food)} rest ${Math.round(p.needs.rest)} company ${Math.round(p.needs.company)} calm ${Math.round(p.needs.calm)}  ${p.kind}`,
  )
