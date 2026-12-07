import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { DriverOffer, Event, EventKind, Pin, Plan, PlanSettings, Problem, RideRequest } from '../api/types'
import { DEFAULT_START, laIso, nextEventDate, planningWeek, weekIdOf } from '../lib/time'

export const CHURCH = {
  address: '6601 Convoy Ct, San Diego, CA 92111, USA',
  lat: 32.8344614,
  lng: -117.1676992,
  place_id: null,
  status: 'ok' as const,
}
const MAX_UNDO = 50

export function makeEvent(kind: EventKind, now: Date = new Date()): Event {
  const date = nextEventDate(kind, now)
  return {
    id: `${kind}-${date}`,
    kind,
    starts_at: laIso(date, DEFAULT_START[kind]),
    destination: { ...CHURCH },
    arrive_buffer_min: 5,
  }
}

/** Everything that belongs to one activity (查经 or 主日); each keeps its own. */
export interface Draft {
  event: Event
  requests: RideRequest[]
  drivers: DriverOffer[]
  settings: PlanSettings
  pins: Pin[]
  plan: Plan | null
}

interface DraftState {
  code: string
  /** Which activity the screens are showing; its draft is spread at the top level. */
  active: EventKind
  /** The other activity's draft, parked while it isn't active. */
  saved: Partial<Record<EventKind, Draft>>
  /** Planning week (its Saturday) the drafts belong to; rolls over every Sunday 18:00 LA. */
  week: string
  /** Server version each local draft is based on (0 = never synced). */
  versions: Record<EventKind, number>
  /** Local edits not yet saved to the server. */
  dirty: Record<EventKind, boolean>
  event: Event
  requests: RideRequest[]
  drivers: DriverOffer[]
  settings: PlanSettings
  pins: Pin[]
  plan: Plan | null
  past: Plan[]
}

interface DraftActions {
  setCode: (code: string) => void
  setEvent: (patch: Partial<Event>) => void
  setSettings: (patch: Partial<PlanSettings>) => void
  upsertRequest: (r: RideRequest) => void
  removeRequest: (id: string) => void
  upsertDriver: (d: DriverOffer) => void
  removeDriver: (id: string) => void
  setPlan: (plan: Plan | null) => void
  /** Swap in server-recomputed times/violations for the same arrangement (no undo step). */
  replacePlan: (plan: Plan) => void
  moveRequest: (requestId: string, toDriverId: string | null, order?: string[]) => void
  reorder: (driverId: string, from: number, to: number) => void
  toggleLock: (driverId: string) => void
  undo: () => void
  switchEvent: (kind: EventKind) => void
  /** Move both activities into the current planning week if a Sunday reset has passed. */
  rollWeek: (now?: Date) => void
  copyRosterFrom: (kind: EventKind) => void
  replaceRoster: (requests: RideRequest[], drivers: DriverOffer[]) => void
  draftOf: (kind: EventKind) => Draft
  loadServerDraft: (kind: EventKind, draft: Draft, version: number) => void
  markSynced: (kind: EventKind, version: number) => void
  markDirty: (kind: EventKind) => void
  /** Set either activity's plan (the parked one is marked for sync). */
  setPlanFor: (kind: EventKind, plan: Plan) => void
  otherRosterSize: () => number
  summary: (kind: EventKind) => { event: Event; hasPlan: boolean; students: number }
  reset: () => void
  problem: () => Problem
}

const freshDraft = (kind: EventKind, now?: Date): Draft => ({
  event: makeEvent(kind, now),
  requests: [],
  drivers: [],
  settings: { comfort_detour_min: 20, stop_service_min: 3 },
  pins: [],
  plan: null,
})

const initial = (): DraftState => ({
  code: '',
  active: 'bible_study',
  saved: {},
  week: planningWeek().id,
  versions: { bible_study: 0, sunday_service: 0 },
  dirty: { bible_study: false, sunday_service: false },
  ...freshDraft('bible_study'),
  past: [],
})

const OTHER: Record<EventKind, EventKind> = { bible_study: 'sunday_service', sunday_service: 'bible_study' }

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id)
  return i < 0 ? [...list, item] : list.map((x, j) => (j === i ? item : x))
}

/** Persisted-state upgrades. v1 → v2: one draft becomes the active one for its kind.
 *  v4: sync metadata; v5: planning week; v6: 3-min stop wait; v7: comfort detour line. */
export function migrateDraft(persisted: unknown, version: number): unknown {
  let s = persisted as Partial<DraftState> & { saved?: Partial<Record<EventKind, Draft>> }
  if (version < 2 && s.event) s = { ...s, active: s.event.kind, saved: {} }

  if (version < 4) {
    // Drafts made before sync existed are unsaved local work.
    const has = (d?: Partial<Draft>) => !!d && ((d.requests?.length ?? 0) + (d.drivers?.length ?? 0) > 0 || !!d.plan)
    const act = (s.active ?? 'bible_study') as EventKind
    const other: EventKind = act === 'bible_study' ? 'sunday_service' : 'bible_study'
    s = {
      ...s,
      versions: { bible_study: 0, sunday_service: 0 },
      dirty: { [act]: has(s), [other]: has(s.saved?.[other]) } as Record<EventKind, boolean>,
    }
  }
  if (version < 6) {
    const bump = (st?: PlanSettings) => (st && st.stop_service_min === 2 ? { ...st, stop_service_min: 3 } : st)
    s = {
      ...s,
      settings: bump(s.settings),
      saved: Object.fromEntries(Object.entries(s.saved ?? {}).map(([k, d]) => [k, d ? { ...d, settings: bump(d.settings)! } : d])),
    }
  }
  if (version < 7) {
    // The hard detour cap became a soft comfort line (20 min); the hard 60-min ceiling is fixed server-side.
    const toComfort = (st?: PlanSettings & { max_detour_min?: number }) => {
      if (!st) return st
      const rest = { ...st }
      delete rest.max_detour_min
      return { ...rest, comfort_detour_min: 20 } as PlanSettings
    }
    s = {
      ...s,
      settings: toComfort(s.settings),
      saved: Object.fromEntries(Object.entries(s.saved ?? {}).map(([k, d]) => [k, d ? { ...d, settings: toComfort(d.settings)! } : d])),
    }
  }
  if (version < 5) {
    // Week = the one the active event already belongs to, so this week's work isn't rolled away.
    s = { ...s, week: s.event?.starts_at ? weekIdOf(s.event.kind, s.event.starts_at) : planningWeek().id }
  }
  return s
}

export const usePlanStore = create<DraftState & DraftActions>()(
  persist(
    (set, get) => {
      /** Apply a change to the current plan, keeping the old one for undo. */
      const edit = (fn: (p: Plan) => Plan) => {
        const { plan, past } = get()
        if (!plan) return
        set({ plan: fn(plan), past: [...past, plan].slice(-MAX_UNDO) })
      }
      const stripFromPlan = (p: Plan, id: string): Plan => ({
        ...p,
        routes: p.routes.map((r) => ({ ...r, request_ids: r.request_ids.filter((x) => x !== id) })),
        unassigned: p.unassigned.filter((u) => u.request_id !== id),
      })

      return {
        ...initial(),
        setCode: (code) => set({ code }),
        setEvent: (patch) => set({ event: { ...get().event, ...patch } }),
        setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
        upsertRequest: (r) => set({ requests: upsert(get().requests, r) }),
        removeRequest: (id) => {
          set({ requests: get().requests.filter((r) => r.id !== id), pins: get().pins.filter((p) => p.request_id !== id) })
          const plan = get().plan
          if (plan) set({ plan: stripFromPlan(plan, id) })
        },
        upsertDriver: (d) => set({ drivers: upsert(get().drivers, d) }),
        removeDriver: (id) => {
          const plan = get().plan
          set({ drivers: get().drivers.filter((d) => d.id !== id), pins: get().pins.filter((p) => p.driver_id !== id) })
          if (plan) {
            const freed = plan.routes.find((r) => r.driver_id === id)?.request_ids ?? []
            set({
              plan: {
                ...plan,
                routes: plan.routes.filter((r) => r.driver_id !== id),
                unassigned: [...plan.unassigned, ...freed.map((rid) => ({ request_id: rid, reason: 'no_seats' as const }))],
              },
            })
          }
        },
        setPlan: (plan) => {
          const { plan: old, past } = get()
          set({ plan, past: old ? [...past, old].slice(-MAX_UNDO) : past })
        },
        // Identical numbers (e.g. a re-check after pulling) must not count as an edit, or devices would ping-pong saves.
        replacePlan: (plan) => {
          if (JSON.stringify(plan) !== JSON.stringify(get().plan)) set({ plan })
        },
        moveRequest: (requestId, toDriverId, order) =>
          edit((p) => {
            const stripped = stripFromPlan(p, requestId)
            if (toDriverId === null) {
              return { ...stripped, unassigned: [...stripped.unassigned, { request_id: requestId, reason: 'no_seats' }] }
            }
            return {
              ...stripped,
              routes: stripped.routes.map((r) =>
                r.driver_id === toDriverId ? { ...r, request_ids: order ?? [...r.request_ids, requestId] } : r,
              ),
            }
          }),
        reorder: (driverId, from, to) =>
          edit((p) => ({
            ...p,
            routes: p.routes.map((r) => {
              if (r.driver_id !== driverId || to < 0 || to >= r.request_ids.length) return r
              const ids = [...r.request_ids]
              const [x] = ids.splice(from, 1)
              ids.splice(to, 0, x)
              return { ...r, request_ids: ids }
            }),
          })),
        toggleLock: (driverId) =>
          edit((p) => ({ ...p, routes: p.routes.map((r) => (r.driver_id === driverId ? { ...r, locked: !r.locked } : r)) })),
        undo: () => {
          const { past } = get()
          if (!past.length) return
          set({ plan: past[past.length - 1], past: past.slice(0, -1) })
        },
        switchEvent: (kind) => {
          const s = get()
          if (kind === s.active) return
          const current: Draft = { event: s.event, requests: s.requests, drivers: s.drivers, settings: s.settings, pins: s.pins, plan: s.plan }
          const next = s.saved[kind] ?? freshDraft(kind)
          set({ ...next, active: kind, saved: { ...s.saved, [s.active]: current, [kind]: undefined }, past: [] })
        },
        rollWeek: (now) => {
          const s = get()
          const week = planningWeek(now).id
          if (s.week === week) return
          // Fresh week: settings and destination kept; empty roster; this week's date at the default time.
          const roll = (d: Draft): Draft => ({
            ...d,
            requests: [],
            drivers: [],
            event: { ...makeEvent(d.event.kind, now), destination: d.event.destination, arrive_buffer_min: d.event.arrive_buffer_min },
            plan: null,
            pins: [],
          })
          const other: EventKind = s.active === 'bible_study' ? 'sunday_service' : 'bible_study'
          const parked = s.saved[other]
          set({
            ...roll(s.draftOf(s.active)),
            saved: parked ? { [other]: roll(parked) } : {},
            week,
            past: [],
            // Last week's unsaved edits are moot; let the server's rolled copy win.
            dirty: { bible_study: false, sunday_service: false },
          })
        },
        copyRosterFrom: (kind) => {
          const src = get().saved[kind]
          if (!src) return
          set({ requests: structuredClone(src.requests), drivers: structuredClone(src.drivers), plan: null, pins: [], past: [] })
        },
        replaceRoster: (requests, drivers) =>
          set({ requests: structuredClone(requests), drivers: structuredClone(drivers), plan: null, pins: [], past: [] }),
        draftOf: (kind) => {
          const s = get()
          if (kind === s.active) return { event: s.event, requests: s.requests, drivers: s.drivers, settings: s.settings, pins: s.pins, plan: s.plan }
          return s.saved[kind] ?? freshDraft(kind)
        },
        loadServerDraft: (kind, draft, version) => {
          const s = get()
          const meta = { versions: { ...s.versions, [kind]: version }, dirty: { ...s.dirty, [kind]: false } }
          if (kind === s.active) set({ ...draft, ...meta, past: [] })
          else set({ saved: { ...s.saved, [kind]: draft }, ...meta })
        },
        markSynced: (kind, version) => {
          const s = get()
          set({ versions: { ...s.versions, [kind]: version }, dirty: { ...s.dirty, [kind]: false } })
        },
        setPlanFor: (kind, plan) => {
          const s = get()
          if (kind === s.active) return s.setPlan(plan)
          const d = s.saved[kind] ?? freshDraft(kind)
          set({ saved: { ...s.saved, [kind]: { ...d, plan } }, dirty: { ...s.dirty, [kind]: true } })
        },
        markDirty: (kind) => {
          if (!get().dirty[kind]) set({ dirty: { ...get().dirty, [kind]: true } })
        },
        otherRosterSize: () => {
          const o = get().saved[OTHER[get().active]]
          return o ? o.requests.length + o.drivers.length : 0
        },
        summary: (kind) => {
          const s = get()
          const d = kind === s.active ? s : s.saved[kind]
          return d ? { event: d.event, hasPlan: !!d.plan, students: d.requests.length } : { event: makeEvent(kind), hasPlan: false, students: 0 }
        },
        reset: () => set({ ...initial(), code: get().code }),
        problem: () => {
          const { event, requests, drivers, settings, pins } = get()
          return { event, requests, drivers, settings, pins }
        },
      }
    },
    {
      name: 'rides-draft-v1',
      version: 7,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ code, active, saved, week, versions, dirty, event, requests, drivers, settings, pins, plan }) =>
        ({ code, active, saved, week, versions, dirty, event, requests, drivers, settings, pins, plan }),
      migrate: migrateDraft,
    },
  ),
)
