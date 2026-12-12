import { describe, expect, it, vi } from 'vitest'
import { channelMembership } from './channel'
import { directoryContinuation, loadVisibleCounters, olderMessagesBefore } from './paging'

const row = (server_id: number) => ({ server_id, views_count: server_id, forwards_count: 0 })
const full = Array.from({ length: 25 }, (_, index) => row(index + 10))

describe('newsletter pagination', () => {
  it('does not mark an unseen channel or subscription as absent before its page is read', () => {
    const channel = (id: string) => id
    expect(channelMembership(['002', '025'], true, '026', channel)).toBeUndefined()
    expect(channelMembership(['002', '025', '026'], false, '026', channel)).toBe(true)
    expect(channelMembership(['002', '025'], true, '024', channel)).toBe(false)
    expect(channelMembership(['026', '002'], false, '026', channel)).toBe(true)
    expect(channelMembership(['026', '002'], false, '027', channel)).toBe(false)
  })

  it('preserves directory cursors and stops missing or cyclic continuations', () => {
    const page = { data: [], has_more: true, next_cursor: ' A+/&= ' }
    expect(directoryContinuation(page, [undefined])).toEqual({ cursor: page.next_cursor })
    expect(directoryContinuation(page, [undefined, page.next_cursor, 'B']).error).toBeTruthy()
    expect(directoryContinuation({ data: [], has_more: true }, []).error).toBeTruthy()
    expect(directoryContinuation({ ...page, has_more: false }, [])).toEqual({})
  })

  it('follows a short v10 page and uses the oldest ID on a full v9 page', () => {
    expect(olderMessagesBefore({ data: [row(71)], next_before: 71 }, 80)).toBe(71)
    expect(olderMessagesBefore({ data: full })).toBe(10)
    expect(olderMessagesBefore({ data: [row(9)] }, 10)).toBeUndefined()
    expect(olderMessagesBefore({ data: [] })).toBeUndefined()
  })

  it('follows v10 update anchors across short pages and v9 anchors across full ones', async () => {
    const v10 = vi
      .fn()
      .mockResolvedValueOnce({ data: [row(12)], next_after: 12 })
      .mockResolvedValueOnce({ data: [row(30)], next_after: 30 })
    expect([...(await loadVisibleCounters([30, 12], v10)).keys()]).toEqual([12, 30])
    expect(v10.mock.calls).toEqual([[11], [12]])

    const v9 = vi
      .fn()
      .mockResolvedValueOnce({ data: full.toReversed() })
      .mockResolvedValueOnce({ data: [row(37)] })
    expect([...(await loadVisibleCounters([37, 10], v9)).keys()]).toEqual([10, 37])
    expect(v9.mock.calls).toEqual([[9], [34]])
  })

  it('propagates second-page failure instead of updating the UI with partial results', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ data: [row(12)], next_after: 12 })
      .mockRejectedValueOnce(new Error('offline'))
    await expect(loadVisibleCounters([30, 12], fetch)).rejects.toThrow('offline')
  })
})
