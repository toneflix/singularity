import { CONTENT, ContentFilter, START_CONTENT, readContent, type ContentSettings } from '@singularity/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Accounts } from '../src/models/accounts/accounts.ts'
import { openAccountStore } from '../src/models/accounts/accountstore.ts'
import { readConfig } from '../src/config.ts'
import { makeGame, play } from './fake.ts'

const EVERYTHING: ContentSettings = { violence: 'graphic', swearing: 'strong', slurs: 'shown', harm: 'warn' }

const seen = (text: string, some: Partial<ContentSettings> = {}) =>
  new ContentFilter({ ...EVERYTHING, ...some }).read(text)

const read = (text: string, some?: Partial<ContentSettings>) =>
  seen(text, some)
    .map((p) => (p.as === 'warned' ? `[${p.text}]` : p.text))
    .join('')

const FIGHT = 'They argued. Tomas punches Raj. There’s blood on the floor. Then they went home.'

describe('what a handler sees', () => {
  it('starts out mild', () => {
    expect(read(`${FIGHT} “Damn it, that’s bullshit, bilger.”`, START_CONTENT)).toBe(
      'They argued. Tomas punches Raj. (gory details hidden) Then they went home. “Damn it, that’s b*******, (slur).”',
    )
  })
  it('leaves everything alone when it’s all turned up, apart from a warning about self-harm and abuse', () => {
    expect(seen(`${FIGHT} “Fuck off, bilger.”`)).toEqual([{ as: 'plain', text: `${FIGHT} “Fuck off, bilger.”` }])
    expect(read('He sat down. “I want to die.” She stayed.')).toBe('He sat down. “[I want to die.]” She stayed.')
  })
  it('hides the gore, or all of the violence', () => {
    expect(read(FIGHT, { violence: 'shown' })).toBe(
      'They argued. Tomas punches Raj. (gory details hidden) Then they went home.',
    )
    expect(read(FIGHT, { violence: 'off' })).toBe('They argued. (violence hidden) Then they went home.')
  })
  it('keeps who said it when it hides what they said', () => {
    expect(read('Nia told Raj “I’ll break your jaw.” He laughed.', { violence: 'off' })).toBe(
      'Nia told Raj “(violence hidden)” He laughed.',
    )
  })
  it('bleeps strong words, or all of them', () => {
    const text = 'Damn it, that’s bullshit.'

    expect(read(text, { swearing: 'mild' })).toBe('Damn it, that’s b*******.')
    expect(read(text, { swearing: 'bleeped' })).toBe('D*** it, that’s b*******.')
  })
  it('hides slurs between tribes, and still bleeps inside a warning', () => {
    expect(read('Move, ashbiters!', { slurs: 'hidden' })).toBe('Move, (slur)!')
    expect(read('I’m so shit I want to die.', { swearing: 'mild' })).toBe('[I’m so s*** I want to die.]')
    expect(read('I want to die.', { harm: 'skip' })).toBe('(self-harm or abuse hidden)')
    expect(read('I want to die.', { harm: 'shown' })).toBe('I want to die.')
  })
  it('doesn’t trip over ordinary words', () => {
    const strict = { violence: 'off', swearing: 'bleeped', slurs: 'hidden', harm: 'skip' } as const

    for (const text of [
      'I beat Raj at volleyball on the beach.',
      'I think my socks have drowned.',
      'The sea is in my blood.',
      'He said hello from the shitake stall in Scunthorpe.',
      'Nia lifts a class of crates, and passes the hammer.',
      'It hurt. It still does.',
    ])
      expect(read(text, strict)).toBe(text)
  })
  it('leaves most of an ordinary month alone, even at its strictest', async () => {
    const g = makeGame()

    await play(g, 10)

    const texts = g.w.events.map((e) => e.text)
    const hidden = texts.filter((t) => seen(t, { violence: 'off', harm: 'skip' }).some((p) => p.as === 'hidden'))

    expect(texts.length).toBeGreaterThan(100)
    expect(hidden.length / texts.length).toBeLessThan(0.05)
  })
  it('warns about a baby nobody stopped for', () => {
    const g = makeGame()

    g.simulation.die(g.w.people.sami!, 'alone')
    expect(seen(g.w.events.find((e) => e.title.endsWith('has died'))!.text).map((p) => p.as)).toEqual([
      'warned',
      'plain',
    ])
  })
})

describe('keeping the choice', () => {
  it('only takes levels that exist', () => {
    expect(readContent(START_CONTENT)).toEqual(START_CONTENT)
    expect(readContent({ ...START_CONTENT, extra: 1 })).toEqual(START_CONTENT)

    for (const bad of [null, 'x', {}, { ...START_CONTENT, harm: 'toString' }, { ...START_CONTENT, violence: 1 }])
      expect(readContent(bad)).toBeNull()

    expect(Object.keys(CONTENT)).toEqual(Object.keys(START_CONTENT))
  })
  it('belongs to the account, and is still there after a restart', async () => {
    const cfg = readConfig({ DATA_DIR: await mkdtemp(join(tmpdir(), 'singularity-')) })
    const store = openAccountStore(cfg)
    const accounts = new Accounts(store)
    const handler = { id: 'h', name: 'H', key: 'h', email: null, password: null, recovery: null }
    const mine = { violence: 'off', swearing: 'mild', slurs: 'hidden', harm: 'skip' } as const

    await store.open()
    await store.add(handler)
    expect(accounts.contentOf((await store.get('h'))!)).toEqual(START_CONTENT)
    await accounts.setContent('h', mine)
    await expect(accounts.setContent('h', { violence: 'lots' })).rejects.toThrow(/choices/)
    await store.close()

    const again = openAccountStore(cfg)

    await again.open()
    expect(accounts.contentOf((await again.get('h'))!)).toEqual(mine)
  })
})
