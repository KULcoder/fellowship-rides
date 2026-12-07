import { describe, expect, it } from 'vitest'
import type { Plan, Problem } from '../api/types'
import { driverText, groupText, navLink, staticMapUrl, toCsv } from './export'

const loc = (address: string, lat: number, lng: number) => ({ address, lat, lng, place_id: null, status: 'ok' as const })
const person = (id: string, name: string, gender: 'M' | 'F', phone: string) => ({ id, name, gender, phone })

const problem: Problem = {
  event: {
    id: 'bible_study-2026-11-28', kind: 'bible_study', starts_at: '2026-11-28T18:30:00-08:00',
    destination: loc('6601 Convoy Ct, San Diego, CA 92111, USA', 32.8344614, -117.1676992), arrive_buffer_min: 5,
  },
  requests: [
    { id: 'a', person: person('pa', '李四', 'M', '858-111-0001'), pickup: loc('1 Main St #2, San Diego', 32.85, -117.2), note: '' },
    { id: 'b', person: person('pb', '王五', 'M', '858-111-0002'), pickup: loc('9 "Elm" St, San Diego, CA', 32.86, -117.21), note: '' },
    { id: 'c', person: person('pc', '赵六', 'F', '858-111-0003'), pickup: loc('7 Oak St', 32.8, -117.1), note: '' },
  ],
  drivers: [
    { id: 'd1', person: person('p1', '张三', 'M', '619-000-0001'), start: loc('3300 Nobel Dr, San Diego', 32.87, -117.22), seats: 4, seat_layout: [1, 3] },
    { id: 'd2', person: person('p2', '钱七', 'F', '619-000-0002'), start: loc('5050 Linda Vista Rd', 32.77, -117.18), seats: 4, seat_layout: [1, 3] },
  ],
  settings: { comfort_detour_min: 20, stop_service_min: 3 },
  pins: [],
}

const plan: Plan = {
  routes: [
    {
      driver_id: 'd1', request_ids: ['a', 'b'], locked: false, front_seat_request_id: 'a',
      depart_at: '2026-11-29T02:40:00Z', arrive_at: '2026-11-29T03:10:00Z',
      etas: { a: '2026-11-29T02:48:00Z', b: '2026-11-29T02:55:00Z' }, drive_min: 30, detour_min: 12,
    },
    { driver_id: 'd2', request_ids: [], locked: false, etas: {}, drive_min: 10, detour_min: 0 },
  ],
  unassigned: [{ request_id: 'c', reason: 'no_seats' }],
  violations: [],
  metrics: { assigned: 2, total: 3, drivers_used: 1, total_detour_min: 12, hard_violations: 0, soft_violations: 0 },
}

describe('export', () => {
  it('group text: one line per car, no phones, unassigned last', () => {
    expect(groupText(problem, plan)).toBe(
      '周六查经 11月28日 接送安排\n\n' +
        '🚗 司机 张三 18:40 出发 → 李四 18:48 → 王五 18:55 → 教会 19:10\n\n' +
        '未分配：赵六',
    )
    expect(groupText(problem, plan)).not.toContain('858')
  })

  it('group text omits the unassigned line when everyone has a car', () => {
    expect(groupText(problem, { ...plan, unassigned: [] })).not.toContain('未分配')
  })

  it('nav link: driver home → stops in order (coordinates) → church, encoded', () => {
    const url = navLink(problem, plan.routes[0])
    expect(url.startsWith('https://www.google.com/maps/dir/?api=1&')).toBe(true)
    const q = new URL(url).searchParams
    expect(q.get('origin')).toBe('3300 Nobel Dr, San Diego')
    expect(q.get('destination')).toBe('6601 Convoy Ct, San Diego, CA 92111, USA')
    expect(q.get('waypoints')).toBe('32.85,-117.2|32.86,-117.21')
    expect(q.get('travelmode')).toBe('driving')
    expect(url).not.toContain('#')
  })

  it('driver text includes phones, addresses and the nav link', () => {
    const t = driverText(problem, plan.routes[0])
    expect(t).toContain('858-111-0001')
    expect(t).toContain('1 Main St #2, San Diego')
    expect(t).toContain('18:40 出发')
    expect(t).toContain(navLink(problem, plan.routes[0]))
  })

  it('csv: BOM, header, quoted fields, unassigned rows', () => {
    const csv = toCsv(problem, plan)
    expect(csv.startsWith('﻿车,顺序,姓名,电话,地址,ETA\r\n')).toBe(true)
    expect(csv).toContain('张三,1,李四,858-111-0001,"1 Main St #2, San Diego",18:48')
    expect(csv).toContain('"9 ""Elm"" St, San Diego, CA"')
    expect(csv).toContain('未分配,,赵六,858-111-0003,7 Oak St,')
  })

  it('static map url: one path per used car, church marker, key, under 8192 chars', () => {
    const url = staticMapUrl(problem, plan, 'KEY')
    expect(url.startsWith('https://maps.googleapis.com/maps/api/staticmap?')).toBe(true)
    expect(url).toContain('key=KEY')
    expect(url.match(/path=/g)).toHaveLength(1)
    expect(url.length).toBeLessThan(8192)
  })

  it('static map uses the encoded road path when one is given', () => {
    const url = staticMapUrl(problem, plan, 'KEY', { d1: 'abc~@' })
    const path = decodeURIComponent(url.split('&').find((p) => p.startsWith('path='))!.slice(5))
    expect(path).toContain('enc:abc~@')
    expect(path).not.toContain('32.85000')
  })
})
