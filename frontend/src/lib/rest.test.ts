import { describe, expect, it } from 'vitest'
import type { DriverOffer, Plan } from '../api/types'
import { driversBusyInOther } from './rest'

const drv = (id: string, personId: string, phone: string): DriverOffer => ({
  id, person: { id: personId, name: id, phone, gender: 'M' }, start: { address: 'x', status: 'ok', lat: 1, lng: 2 }, seats: 4, seat_layout: [1, 3],
})
const planWith = (driving: string[]): Plan => ({
  routes: driving.map((d) => ({ driver_id: d, request_ids: ['s'], locked: false, etas: {}, drive_min: 0, detour_min: 0 })),
  unassigned: [], violations: [],
  metrics: { assigned: 0, total: 0, drivers_used: 0, total_detour_min: 0, hard_violations: 0, soft_violations: 0 },
})

describe('driversBusyInOther', () => {
  it('matches the same person (copied roster) or the same phone number', () => {
    const mine = [drv('a', 'p1', '619-000-0001'), drv('b', 'p2', '(619) 000-0002'), drv('c', 'p3', '619-000-0003')]
    const theirs = [drv('x', 'p1', ''), drv('y', 'other', '6190000002'), drv('z', 'p3', '619-000-0003')]
    expect(driversBusyInOther(mine, theirs, planWith(['x', 'y']))).toEqual(new Set(['a', 'b']))
  })

  it('no other plan means nobody to rest', () => {
    expect(driversBusyInOther([drv('a', 'p1', '1')], [], null)).toEqual(new Set())
  })
})
