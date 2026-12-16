import { describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from '../../src/utils/persistStorage'

function storage(persisted: boolean, grant: boolean | Error) {
  return {
    persisted: vi.fn(async () => persisted),
    persist: vi.fn(async () => {
      if (grant instanceof Error) throw grant
      return grant
    }),
  }
}

describe('requestPersistentStorage', () => {
  it('does not ask again when storage is already persistent', async () => {
    const s = storage(true, false)
    expect(await requestPersistentStorage(s)).toBe(true)
    expect(s.persist).not.toHaveBeenCalled()
  })
  it('asks and reports what the browser decided', async () => {
    const granted = storage(false, true)
    expect(await requestPersistentStorage(granted)).toBe(true)
    expect(granted.persist).toHaveBeenCalledOnce()
    expect(await requestPersistentStorage(storage(false, false))).toBe(false)
  })
  it('returns false without the API or when it throws', async () => {
    expect(await requestPersistentStorage(undefined)).toBe(false)
    expect(await requestPersistentStorage({} as never)).toBe(false)
    expect(await requestPersistentStorage(storage(false, new Error('blocked')))).toBe(false)
  })
})
