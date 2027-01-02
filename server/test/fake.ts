import { AiGateway } from '../src/services/ai/ai.ts'
import { readConfig } from '../src/config.ts'
import { Game } from '../src/models/game/game.ts'
import type { Perks } from '../src/models/payments/memberships.ts'
import { newCity } from '../src/models/game/seed.ts'

export const CLOUD = { CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'tok' }

export function makeGame(
  env: Record<string, string> = {},
  extra: ConstructorParameters<typeof AiGateway>[1] = {},
  seed?: number,
  perks?: Perks,
) {
  const cfg = readConfig(env)

  return new Game(newCity('test', seed), cfg, new AiGateway(cfg, extra), perks)
}

/** The handler in the tests. */
export const ME = 'me'

/** A game where the handler has their purse and watches over some of the first ten. */
export function makeMine(ids: string[], ...rest: Parameters<typeof makeGame>) {
  const g = makeGame(...rest)

  g.greet(ME)
  for (const id of ids) g.claim(ME, id)

  return g
}

export async function play(game: Game, days: number) {
  for (let i = 0; i < days * 48; i++) {
    game.advance(30)
    await game.settle()
  }
}

export const reply = (content: string, usage = { prompt_tokens: 700, completion_tokens: 60 }) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }], usage }), { status: 200 })
