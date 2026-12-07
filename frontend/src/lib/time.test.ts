import { describe, expect, it } from 'vitest'
import { fmtTime, laIso, planningWeek } from './time'

describe('time helpers', () => {
  it('builds an LA-offset ISO string (standard and daylight time)', () => {
    expect(laIso('2026-11-28', '18:30')).toBe('2026-11-28T18:30:00-08:00')
    expect(laIso('2026-07-04', '09:30')).toBe('2026-07-04T09:30:00-07:00')
  })

  it('planning week: midweek targets the coming weekend', () => {
    expect(planningWeek(new Date('2026-11-25T18:00:00Z'))).toEqual({
      id: '2026-11-28', saturday: '2026-11-28', sunday: '2026-11-29', resetsAt: '2026-11-29T18:00:00-08:00',
    })
  })

  it('planning week: the weekend itself stays until Sunday 18:00 LA, then moves on', () => {
    expect(planningWeek(new Date('2026-11-29T05:00:00Z')).id).toBe('2026-11-28') // Sat 21:00 LA
    expect(planningWeek(new Date('2026-11-30T01:59:00Z')).id).toBe('2026-11-28') // Sun 17:59 LA
    expect(planningWeek(new Date('2026-11-30T02:00:00Z')).id).toBe('2026-12-05') // Sun 18:00 LA
  })

  it('formats a time as HH:MM in LA', () => {
    expect(fmtTime('2026-11-29T02:25:00Z')).toBe('18:25')
  })
})
