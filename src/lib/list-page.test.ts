import { describe, expect, it } from 'vitest'
import { listPage, nextListOffset } from './list-page'

describe('offset lists', () => {
  it('uses legacy results as one complete list even when they contain 25 or more rows', () => {
    expect(listPage(null)).toEqual({ data: [] })
    expect(nextListOffset(listPage(Array.from({ length: 26 }, (_, i) => i)))).toBeUndefined()
  })

  it('continues at the next unread offset until the reported total is reached', () => {
    expect(
      nextListOffset(listPage(Array(25).fill('row'), { limit: 25, offset: 0, total: 26 })),
    ).toBe(25)
    expect(nextListOffset(listPage(['last'], { limit: 25, offset: 25, total: 26 }))).toBeUndefined()
    expect(nextListOffset(listPage([], { limit: 25, offset: 26, total: 26 }))).toBeUndefined()
  })

  it('rejects a page which cannot advance', () => {
    expect(() => listPage([], { limit: 25, offset: 0, total: 26 })).toThrow()
  })
})
