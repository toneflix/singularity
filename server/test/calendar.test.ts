import { Calendar, DAY, YEAR, seasonOf } from '@singularity/shared'
import { describe, expect, it } from 'vitest'
import { Mind } from '../src/services/ai/mind.ts'
import { Views } from '../src/views/views.ts'
import { ME, makeGame } from './fake.ts'

describe('the calendar', () => {
  const calendar = new Calendar(2040)

  it('starts on day 1 of the base year', () => {
    expect(calendar.dateText(0)).toBe('Day 1, 2040')
  })
  it('moves to the next year at midnight after day 12, when spring comes round', () => {
    expect(calendar.dateText(YEAR - 1)).toBe('Day 12, 2040')
    expect(calendar.dateText(YEAR)).toBe('Day 1, 2041')
    expect([seasonOf(YEAR - 1), seasonOf(YEAR)]).toEqual(['winter', 'spring'])
    expect(calendar.dateText(YEAR * 10 + DAY * 4)).toBe('Day 5, 2050')
  })
  it('tells handlers the year set in WORLD_BASE_YEAR', () => {
    const at = (env: Record<string, string>) => {
      const g = makeGame(env)
      const views = new Views(g, g.cfg)

      return views.seenBy(ME, views.snapshot()).city.baseYear
    }

    expect([at({}), at({ WORLD_BASE_YEAR: '1999' })]).toEqual([2027, 1999])
  })
  it('lets characters know what year it is', () => {
    const g = makeGame()

    g.w.time += YEAR * 3

    const mind = new Mind(g.city, g.decisions, undefined, undefined, undefined, undefined, undefined, calendar)

    expect(mind.momentAsk(g.w.people.ada!, { type: 'free' }, []).user).toContain('in the year 2043')
  })
})
