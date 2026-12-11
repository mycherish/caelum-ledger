import { afterEach, describe, expect, it, vi } from 'vitest'
import { createId } from '../../src/domain/id'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const realGetRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createId', () => {
  it('uses crypto.randomUUID when it is available', () => {
    const randomUUID = vi.fn(() => '11111111-1111-4111-8111-111111111111')
    vi.stubGlobal('crypto', { randomUUID, getRandomValues: realGetRandomValues })

    expect(createId()).toBe('11111111-1111-4111-8111-111111111111')
    expect(randomUUID).toHaveBeenCalledTimes(1)
  })

  it('falls back to crypto.getRandomValues when randomUUID is unavailable', () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.fill(0xab)
      return bytes
    })
    vi.stubGlobal('crypto', { getRandomValues })

    const id = createId()

    expect(getRandomValues).toHaveBeenCalledTimes(1)
    expect(id).toBe('abababab-abab-4bab-abab-abababababab')
    expect(id).toMatch(UUID_V4)
  })

  it('falls back when randomUUID throws or returns a malformed value', () => {
    const malformed = vi.fn((bytes: Uint8Array) => {
      bytes.fill(0x11)
      return bytes
    })
    vi.stubGlobal('crypto', { randomUUID: () => 'not-a-uuid', getRandomValues: malformed })
    expect(createId()).toMatch(UUID_V4)
    expect(malformed).toHaveBeenCalledTimes(1)

    vi.stubGlobal('crypto', { randomUUID: () => { throw new Error('blocked') }, getRandomValues: malformed })
    expect(createId()).toMatch(UUID_V4)
  })

  it('generates 1000 unique UUID v4 ids', () => {
    const ids = Array.from({ length: 1000 }, () => createId())
    expect(new Set(ids).size).toBe(1000)
    for (const id of ids) expect(id).toMatch(UUID_V4)
  })

  it('throws a clear error when no reliable random source exists', () => {
    vi.stubGlobal('crypto', undefined)
    expect(() => createId()).toThrow('无法生成账单 ID')
  })

  it('throws a clear error when getRandomValues fails', () => {
    vi.stubGlobal('crypto', { getRandomValues: () => { throw new Error('unavailable') } })
    expect(() => createId()).toThrow('无法生成账单 ID')
  })
})
