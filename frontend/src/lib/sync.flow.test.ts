import { beforeEach, describe, expect, it, vi } from 'vitest'

// In-memory stand-in for the server's optimistic draft store.
const server: Record<string, { version: number; draft: unknown }> = {}
vi.mock('../api/client', () => {
  class ApiError extends Error {
    status: number
    body: unknown
    constructor(status: number, message: string, body?: unknown) {
      super(message)
      this.status = status
      this.body = body
    }
  }
  return {
    ApiError,
    api: {
      getDrafts: async () => JSON.parse(JSON.stringify(server)),
      saveDraft: async (kind: string, base: number, draft: unknown) => {
        const cur = server[kind]?.version ?? 0
        if (cur !== base) throw new ApiError(409, 'conflict', { detail: { version: cur, draft: server[kind]?.draft } })
        server[kind] = { version: cur + 1, draft: JSON.parse(JSON.stringify(draft)) }
        return { version: cur + 1 }
      },
    },
  }
})

const { syncNow, resolveConflict } = await import('./sync')
const { usePlanStore } = await import('../store/plan')
const { useUi } = await import('../store/ui')

const student = (id: string) => ({
  id, person: { id: `p${id}`, name: id, phone: '', gender: 'M' as const }, pickup: { address: id, status: 'ok' as const, lat: 1, lng: 2 }, note: '',
})

/** Each "device" is a snapshot of the persisted store we swap in and out. */
let deviceA: unknown
let deviceB: unknown
const use = (snap: unknown) => usePlanStore.setState(snap as never, true)
const save = () => ({ ...usePlanStore.getState() })

describe('draft sync between two devices', () => {
  beforeEach(() => {
    for (const k of Object.keys(server)) delete server[k]
    usePlanStore.getState().reset()
    useUi.getState().setConflict(null)
  })

  it('A uploads, B pulls, B edits and pushes, A then gets a conflict and can take theirs', async () => {
    usePlanStore.getState().replaceRoster([student('a')], [])
    usePlanStore.getState().markDirty('bible_study')
    await syncNow()
    expect(server.bible_study.version).toBe(1)
    expect(usePlanStore.getState().dirty.bible_study).toBe(false)
    deviceA = save()

    usePlanStore.getState().reset() // fresh device B
    await syncNow()
    expect(usePlanStore.getState().requests.map((r) => r.id)).toEqual(['a'])
    expect(usePlanStore.getState().versions.bible_study).toBe(1)

    usePlanStore.getState().upsertRequest(student('b'))
    usePlanStore.getState().markDirty('bible_study')
    await syncNow()
    expect(server.bible_study.version).toBe(2)
    deviceB = save()

    use(deviceA) // A edits on the old version → conflict
    usePlanStore.getState().upsertRequest(student('c'))
    usePlanStore.getState().markDirty('bible_study')
    await syncNow()
    expect(useUi.getState().conflict?.version).toBe(2)
    resolveConflict('theirs')
    expect(usePlanStore.getState().requests.map((r) => r.id)).toEqual(['a', 'b'])
    expect(usePlanStore.getState().dirty.bible_study).toBe(false)
    void deviceB
  })

  it('choosing "mine" overwrites the server copy', async () => {
    server.bible_study = { version: 3, draft: { ...usePlanStore.getState().draftOf('bible_study'), requests: [student('x')] } }
    usePlanStore.getState().replaceRoster([student('mine')], [])
    usePlanStore.getState().markDirty('bible_study')
    await syncNow()
    expect(useUi.getState().conflict).not.toBeNull()
    resolveConflict('mine')
    await vi.waitFor(() => expect(server.bible_study.version).toBe(4))
    expect((server.bible_study.draft as { requests: { id: string }[] }).requests.map((r) => r.id)).toEqual(['mine'])
  })
})
