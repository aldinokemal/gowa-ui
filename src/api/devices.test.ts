import { afterEach, describe, expect, it, vi } from 'vitest'
import { listDevices } from '@/api/devices'
import { http } from '@/lib/http'
import { nextListOffset } from '@/lib/list-page'

const devices = Array.from({ length: 26 }, (_, index) => ({ id: `slot-${index + 1}` }))

describe('registry pagination', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads a version 9 array once, including slot 26', async () => {
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: devices } })
    const page = await listDevices()
    expect(page.data[25]).toEqual({ id: 'slot-26' })
    expect(nextListOffset(page)).toBeUndefined()
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('accepts a null registry from an empty version 9 server', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ data: { results: null } })
    expect((await listDevices()).data).toEqual([])
  })

  it('reaches slot 26 on a version 10 server using the returned offset', async () => {
    const get = vi.spyOn(http, 'get').mockImplementation(async (_url, config) => {
      if (!config?.params) throw new Error('Missing page parameters')
      const { offset, limit } = config.params as { offset: number; limit: number }
      return {
        data: {
          results: {
            data: devices.slice(offset, offset + limit),
            pagination: { limit, offset, total: devices.length },
          },
        },
      }
    })
    const first = await listDevices()
    expect(first.data).toHaveLength(25)
    expect(nextListOffset(first)).toBe(25)
    const last = await listDevices(nextListOffset(first))
    expect(last.data).toEqual([{ id: 'slot-26' }])
    expect(nextListOffset(last)).toBeUndefined()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('surfaces a malformed v10 response instead of treating it as a complete v9 array', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ data: { results: { data: devices } } })
    await expect(listDevices()).rejects.toThrow()
  })
})
