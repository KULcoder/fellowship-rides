import { describe, expect, it } from 'vitest'
import type { RideRequest } from '../api/types'
import { planImport, type Signup } from './signupImport'

const s = (name: string, contact: string, sat: string | null, sun: string | null, gender: 'M' | 'F' | null = 'M'): Signup => ({
  name, contact, gender, bible_study: sat, sunday_service: sun, submitted_at: '2026-11-30T09:00:00-08:00',
})
const existing: RideRequest = {
  id: 'r1', person: { id: 'p1', name: '陈一', phone: '(858) 111-2222', gender: 'M' }, pickup: { address: 'x', status: 'ok' }, note: '',
}

describe('planImport', () => {
  it('picks only signups for this activity and marks people already on the roster', () => {
    const items = planImport([s('陈一', '858-111-2222', 'A', null), s('林二', 'wx_lin', null, 'B'), s('黄三', '858-3', 'C', 'D')], 'bible_study', [existing])
    expect(items.map((i) => [i.signup.name, i.status, i.address])).toEqual([
      ['陈一', 'existing', 'A'],
      ['黄三', 'new', 'C'],
    ])
  })

  it('flags missing gender and blank address', () => {
    const [a, b] = planImport([s('周四', 'x', '', null), s('吴五', 'y', 'E', null, null)], 'bible_study', [])
    expect(a.problems).toEqual(['地址没填'])
    expect(b.problems).toEqual(['性别没填'])
  })
})
