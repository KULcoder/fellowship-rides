import { create } from 'zustand'
import type { EventKind } from '../api/types'
import type { Draft } from './plan'

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'conflict'
export interface Conflict {
  kind: EventKind
  version: number
  draft: Draft
}

interface UiState {
  message: string | null
  tone: 'error' | 'info'
  sync: SyncState
  conflict: Conflict | null
  show: (message: string, tone?: 'error' | 'info') => void
  clear: () => void
  setSync: (s: SyncState) => void
  setConflict: (c: Conflict | null) => void
}

export const useUi = create<UiState>((set) => ({
  message: null,
  tone: 'info',
  sync: 'idle',
  conflict: null,
  show: (message, tone = 'info') => set({ message, tone }),
  clear: () => set({ message: null }),
  setSync: (sync) => set({ sync }),
  setConflict: (conflict) => set({ conflict }),
}))
