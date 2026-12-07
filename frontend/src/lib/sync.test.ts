import { describe, expect, it } from 'vitest'
import { syncAction } from './sync'

describe('syncAction', () => {
  it('uploads a local draft the server has never seen', () => {
    expect(syncAction({ localVersion: 0, dirty: false, hasContent: true, server: undefined })).toEqual({ type: 'push', base: 0 })
    expect(syncAction({ localVersion: 0, dirty: false, hasContent: false, server: undefined })).toEqual({ type: 'none' })
  })

  it('pulls a newer server copy when nothing local is unsaved', () => {
    expect(syncAction({ localVersion: 2, dirty: false, hasContent: true, server: { version: 3 } })).toEqual({ type: 'pull' })
  })

  it('reports a conflict when the server is newer and local edits are unsaved', () => {
    expect(syncAction({ localVersion: 2, dirty: true, hasContent: true, server: { version: 3 } })).toEqual({ type: 'conflict' })
  })

  it('pushes unsaved edits on the same version, otherwise does nothing', () => {
    expect(syncAction({ localVersion: 3, dirty: true, hasContent: true, server: { version: 3 } })).toEqual({ type: 'push', base: 3 })
    expect(syncAction({ localVersion: 3, dirty: false, hasContent: true, server: { version: 3 } })).toEqual({ type: 'none' })
  })

  it('a first-time device with its own data and an existing server copy must choose', () => {
    expect(syncAction({ localVersion: 0, dirty: true, hasContent: true, server: { version: 1 } })).toEqual({ type: 'conflict' })
  })
})
