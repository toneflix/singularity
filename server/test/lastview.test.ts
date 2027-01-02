import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ViewKeeper, type LastView } from '../../client/src/city/lastView.ts'

const LAST: LastView = {
  view: { x: 46, z: -6, far: 19, turn: 0.9, tilt: 0.7 },
  who: 'raj',
  inside: { building: 'harbour_row 1', floor: 1 },
}

describe('the last view', () => {
  const kept = new Map<string, string>()

  beforeEach(() => {
    kept.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    })
  })
  afterEach(() => void vi.unstubAllGlobals())

  it('comes back just as it was left', () => {
    new ViewKeeper('home legacy').write(LAST)

    expect(new ViewKeeper('home legacy').read()).toEqual(LAST)
  })

  it('belongs to one handler in one world', () => {
    new ViewKeeper('home legacy').write(LAST)

    expect(new ViewKeeper('home someone').read()).toBeNull()
    expect(new ViewKeeper('elsewhere legacy').read()).toBeNull()
  })

  it('is left alone when it can’t be read', () => {
    const keeper = new ViewKeeper('home legacy')

    expect(keeper.read()).toBeNull()

    for (const broken of ['not json', 'null', JSON.stringify({ owner: 'home legacy', view: { x: 1 } })]) {
      kept.set('singularity-never-view', broken)
      expect(keeper.read()).toBeNull()
    }
  })
})
