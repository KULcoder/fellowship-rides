import { beforeEach, describe, expect, it } from 'vitest'
import type { Plan } from '../api/types'
import { migrateDraft, usePlanStore } from './plan'

const plan = (routes: { driver_id: string; request_ids: string[]; locked?: boolean }[]): Plan => ({
  routes: routes.map((r) => ({ locked: false, etas: {}, drive_min: 0, detour_min: 0, ...r })),
  unassigned: [],
  violations: [],
  metrics: { assigned: 0, total: 0, drivers_used: 0, total_detour_min: 0, hard_violations: 0, soft_violations: 0 },
})

const routeIds = () => usePlanStore.getState().plan!.routes.map((r) => r.request_ids)

describe('plan store', () => {
  beforeEach(() => {
    usePlanStore.getState().reset()
    usePlanStore.getState().setPlan(plan([{ driver_id: 'd1', request_ids: ['a', 'b'] }, { driver_id: 'd2', request_ids: ['c'] }]))
  })

  it('moves a student and undo restores', () => {
    usePlanStore.getState().moveRequest('a', 'd2')
    expect(routeIds()).toEqual([['b'], ['c', 'a']])
    usePlanStore.getState().undo()
    expect(routeIds()).toEqual([['a', 'b'], ['c']])
  })

  it('moves into a given order', () => {
    usePlanStore.getState().moveRequest('a', 'd2', ['a', 'c'])
    expect(routeIds()).toEqual([['b'], ['a', 'c']])
  })

  it('moves a student to unassigned', () => {
    usePlanStore.getState().moveRequest('b', null)
    expect(routeIds()).toEqual([['a'], ['c']])
    expect(usePlanStore.getState().plan!.unassigned.map((u) => u.request_id)).toEqual(['b'])
  })

  it('reorders and toggles lock', () => {
    usePlanStore.getState().reorder('d1', 0, 1)
    expect(routeIds()[0]).toEqual(['b', 'a'])
    usePlanStore.getState().toggleLock('d1')
    expect(usePlanStore.getState().plan!.routes[0].locked).toBe(true)
  })

  it('replacing the plan with recomputed times adds no undo step', () => {
    const before = usePlanStore.getState().past.length
    usePlanStore.getState().replacePlan(plan([{ driver_id: 'd1', request_ids: ['a', 'b'], locked: true }]))
    expect(usePlanStore.getState().past.length).toBe(before)
    expect(usePlanStore.getState().plan!.routes[0].locked).toBe(true)
  })

  it('keeps at most 50 undo steps', () => {
    for (let i = 0; i < 60; i++) usePlanStore.getState().reorder('d1', 0, 1)
    expect(usePlanStore.getState().past.length).toBe(50)
  })

  it('removing a student also removes them from the plan', () => {
    usePlanStore.getState().removeRequest('c')
    expect(routeIds()).toEqual([['a', 'b'], []])
  })

  it('rolls both activities into the new week at the Sunday reset, clearing rosters', () => {
    const st = usePlanStore.getState
    st().upsertRequest({ id: 'x', person: { id: 'px', name: 'X', phone: '', gender: 'M' }, pickup: { address: 'A', status: 'ok', lat: 1, lng: 2 }, note: '' })
    st().switchEvent('sunday_service')
    st().switchEvent('bible_study')
    st().rollWeek(new Date('2026-11-25T18:00:00Z'))
    expect(st().week).toBe('2026-11-28')
    st().rollWeek(new Date('2026-11-30T02:00:00Z')) // Sunday 18:00 LA
    expect(st().week).toBe('2026-12-05')
    expect(st().event.starts_at).toBe('2026-12-05T18:30:00-08:00')
    expect(st().plan).toBeNull()
    expect(st().requests).toEqual([]) // weekly reset clears the roster
    expect(st().draftOf('sunday_service').event.starts_at).toBe('2026-12-06T09:30:00-08:00')
    const before = st().event
    st().rollWeek(new Date('2026-12-01T18:00:00Z'))
    expect(st().event).toBe(before) // idempotent within the week
    st().rollWeek(new Date('2026-11-25T18:00:00Z')) // a draft from a later week is brought back too
    expect(st().event.starts_at).toBe('2026-11-28T18:30:00-08:00')
  })

  it('switching to Sunday and back keeps the Saturday plan and roster', () => {
    const st = usePlanStore.getState
    st().upsertRequest({ id: 'x', person: { id: 'px', name: 'X', phone: '', gender: 'M' }, pickup: { address: 'A', status: 'ok', lat: 1, lng: 2 }, note: '' })
    expect(st().active).toBe('bible_study')
    st().switchEvent('sunday_service')
    expect(st().event.kind).toBe('sunday_service')
    expect(st().event.starts_at.slice(11, 16)).toBe('09:30')
    expect(st().plan).toBeNull()
    expect(st().requests).toEqual([])
    st().switchEvent('bible_study')
    expect(routeIds()).toEqual([['a', 'b'], ['c']])
    expect(st().requests.map((r) => r.id)).toEqual(['x'])
  })

  it('switching clears undo history', () => {
    usePlanStore.getState().reorder('d1', 0, 1)
    usePlanStore.getState().switchEvent('sunday_service')
    expect(usePlanStore.getState().past).toEqual([])
  })

  it('copies the roster from the other event', () => {
    const st = usePlanStore.getState
    st().upsertRequest({ id: 'x', person: { id: 'px', name: 'X', phone: '', gender: 'M' }, pickup: { address: 'A', status: 'ok', lat: 1, lng: 2 }, note: '' })
    st().switchEvent('sunday_service')
    expect(st().otherRosterSize()).toBe(1)
    st().copyRosterFrom('bible_study')
    expect(st().requests.map((r) => r.person.name)).toEqual(['X'])
    expect(st().plan).toBeNull()
  })

  it('reports whether each event has a plan', () => {
    const st = usePlanStore.getState
    st().switchEvent('sunday_service')
    expect(st().summary('bible_study').hasPlan).toBe(true)
    expect(st().summary('sunday_service').hasPlan).toBe(false)
  })

  it('replaceRoster swaps the active roster and clears the plan', () => {
    const st = usePlanStore.getState
    st().replaceRoster(
      [{ id: 'n1', person: { id: 'p', name: 'N', phone: '', gender: 'F' }, pickup: { address: 'A', status: 'ok', lat: 1, lng: 2 }, note: '' }],
      [],
    )
    expect(st().requests.map((r) => r.id)).toEqual(['n1'])
    expect(st().drivers).toEqual([])
    expect(st().plan).toBeNull()
    expect(st().past).toEqual([])
  })

  it('a new activity defaults to a 20-minute comfort detour', () => {
    usePlanStore.getState().switchEvent('sunday_service')
    expect(usePlanStore.getState().settings.comfort_detour_min).toBe(20)
  })

  it('migration v7 replaces the old hard detour cap with the 20-minute comfort line', () => {
    const ev = { kind: 'bible_study', starts_at: '2026-11-28T18:30:00-08:00' }
    const out = migrateDraft({ event: ev, settings: { max_detour_min: 35, stop_service_min: 3 }, saved: {} }, 6) as {
      settings: Record<string, number>
    }
    expect(out.settings).toEqual({ comfort_detour_min: 20, stop_service_min: 3 })
    const v1 = migrateDraft({ event: { kind: 'bible_study' }, settings: { max_detour_min: 25, stop_service_min: 2 } }, 0) as { active: string }
    expect(v1.active).toBe('bible_study')
  })

  it('migration v6 moves the old 2-minute stop wait to 3 minutes', () => {
    const out = migrateDraft({ event: { kind: 'bible_study', starts_at: '2026-11-28T18:30:00-08:00' }, settings: { comfort_detour_min: 20, stop_service_min: 2 }, saved: {} }, 5) as {
      settings: { stop_service_min: number }
    }
    expect(out.settings.stop_service_min).toBe(3)
  })

  it('setPlanFor updates the parked activity and marks it for sync', () => {
    const st = usePlanStore.getState
    const p = plan([{ driver_id: 'z', request_ids: ['q'] }])
    st().setPlanFor('sunday_service', p)
    expect(st().draftOf('sunday_service').plan).toEqual(p)
    expect(st().dirty.sunday_service).toBe(true)
    st().setPlanFor('bible_study', p)
    expect(routeIds()).toEqual([['q']])
    expect(st().past.length).toBeGreaterThan(0) // active day keeps undo
  })
})
