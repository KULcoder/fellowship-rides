import { useEffect } from 'react'
import { api, ApiError } from '../api/client'
import type { EventKind } from '../api/types'
import { usePlanStore, type Draft } from '../store/plan'
import { useUi } from '../store/ui'

export type SyncAction = { type: 'push'; base: number } | { type: 'pull' } | { type: 'conflict' } | { type: 'none' }

/** What to do for one activity given the local state and the server's copy (if any). */
export function syncAction(a: { localVersion: number; dirty: boolean; hasContent: boolean; server?: { version: number } }): SyncAction {
  if (!a.server) return a.hasContent || a.dirty ? { type: 'push', base: 0 } : { type: 'none' }
  if (a.server.version > a.localVersion) return a.dirty ? { type: 'conflict' } : { type: 'pull' }
  if (a.server.version < a.localVersion) return { type: 'push', base: a.server.version }
  return a.dirty ? { type: 'push', base: a.localVersion } : { type: 'none' }
}

const KINDS: EventKind[] = ['bible_study', 'sunday_service']
const hasContent = (d: Draft) => d.requests.length + d.drivers.length > 0 || !!d.plan
let applyingRemote = false
let pushing = false
let rerun = false

function load(kind: EventKind, draft: Draft, version: number) {
  applyingRemote = true
  try {
    usePlanStore.getState().loadServerDraft(kind, draft, version)
  } finally {
    applyingRemote = false
  }
}

async function push(kind: EventKind, base: number) {
  const st = usePlanStore.getState()
  const sent = st.draftOf(kind)
  useUi.getState().setSync('saving')
  try {
    const { version } = await api.saveDraft(kind, base, sent)
    // Only clear the flag if nothing changed while the request was in flight.
    if (usePlanStore.getState().draftOf(kind) === sent || JSON.stringify(usePlanStore.getState().draftOf(kind)) === JSON.stringify(sent)) {
      usePlanStore.getState().markSynced(kind, version)
    } else {
      usePlanStore.setState((s) => ({ versions: { ...s.versions, [kind]: version } }))
    }
    useUi.getState().setSync('saved')
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      const cur = (e.body as { detail?: { version: number; draft: Draft } } | undefined)?.detail
      if (cur) useUi.getState().setConflict({ kind, version: cur.version, draft: cur.draft })
      useUi.getState().setSync('conflict')
    } else {
      useUi.getState().setSync('offline')
    }
  }
}

/** Compare with the server and push / pull / flag conflicts for both activities. */
export async function syncNow() {
  if (pushing) {
    rerun = true // an edit arrived mid-sync; go again when this pass finishes
    return
  }
  pushing = true
  try {
    // Cross the Sunday reset locally first (without marking it as an edit), then compare with the server.
    applyingRemote = true
    try {
      usePlanStore.getState().rollWeek()
    } finally {
      applyingRemote = false
    }
    const remote = await api.getDrafts()
    for (const kind of KINDS) {
      const st = usePlanStore.getState()
      const server = remote[kind]
      const action = syncAction({ localVersion: st.versions[kind], dirty: st.dirty[kind], hasContent: hasContent(st.draftOf(kind)), server })
      if (action.type === 'pull' && server) load(kind, server.draft as Draft, server.version)
      else if (action.type === 'push') await push(kind, action.base)
      else if (action.type === 'conflict' && server) {
        useUi.getState().setConflict({ kind, version: server.version, draft: server.draft as Draft })
        useUi.getState().setSync('conflict')
      }
    }
    if (useUi.getState().sync !== 'conflict') useUi.getState().setSync('saved')
  } catch {
    useUi.getState().setSync('offline')
  } finally {
    pushing = false
    if (rerun) {
      rerun = false
      void syncNow()
    }
  }
}

export function resolveConflict(choice: 'theirs' | 'mine') {
  const c = useUi.getState().conflict
  if (!c) return
  useUi.getState().setConflict(null)
  if (choice === 'theirs') {
    load(c.kind, c.draft, c.version)
    useUi.getState().setSync('saved')
  } else {
    void push(c.kind, c.version)
  }
}

/** Keeps the local drafts and the server in step while the coordinator app is open. */
export function useDraftSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    void syncNow()
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsub = usePlanStore.subscribe((s, prev) => {
      if (applyingRemote || s.active !== prev.active) return
      const changed = s.event !== prev.event || s.requests !== prev.requests || s.drivers !== prev.drivers ||
        s.settings !== prev.settings || s.pins !== prev.pins || s.plan !== prev.plan
      if (!changed) return
      s.markDirty(s.active)
      clearTimeout(timer)
      timer = setTimeout(() => void syncNow(), 800)
    })
    const onVisible = () => document.visibilityState === 'visible' && void syncNow()
    document.addEventListener('visibilitychange', onVisible)
    const poll = setInterval(() => document.visibilityState === 'visible' && void syncNow(), 30000)
    return () => {
      unsub()
      clearTimeout(timer)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled])
}
