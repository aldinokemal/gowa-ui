import { afterEach, describe, expect, it, vi } from 'vitest'
import { listContacts } from '@/api/user'
import { nextListOffset } from '@/lib/list-page'
import { http } from '@/lib/http'

const contacts = Array.from({ length: 26 }, (_, index) => ({
  jid: `${index + 1}@s.whatsapp.net`,
  name: `Contact ${index + 1}`,
}))

afterEach(() => vi.restoreAllMocks())

describe('contact list compatibility', () => {
  it('reads a v9 list in one request, including contacts beyond 25', async () => {
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: { data: contacts } } })
    const page = await listContacts('desk/a', 0)
    expect(page.data[25]).toEqual(contacts[25])
    expect(nextListOffset(page)).toBeUndefined()
    expect(get).toHaveBeenCalledOnce()
  })

  it('accepts an empty v9 address book', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ data: { results: { data: null } } })
    expect(await listContacts('desk/a', 0)).toEqual({ data: [] })
  })

  it('requests the next v10 page under the same device', async () => {
    const get = vi.spyOn(http, 'get')
    for (const offset of [0, 25]) {
      get.mockResolvedValueOnce({
        data: {
          results: {
            data: contacts.slice(offset, offset + 25),
            pagination: { offset, limit: 25, total: 26 },
          },
        },
      })
    }
    const first = await listContacts('desk/a', 0)
    const next = nextListOffset(first)
    expect(next).toBe(25)
    if (next === undefined) throw new Error('Missing second page')
    const last = await listContacts('desk/a', next)
    expect([...first.data, ...last.data]).toEqual(contacts)
    expect(nextListOffset(last)).toBeUndefined()
    for (const [index, offset] of [0, 25].entries()) {
      expect(get).toHaveBeenNthCalledWith(index + 1, '/user/my/contacts', {
        params: { limit: 25, offset },
        headers: { 'X-Device-Id': 'desk%2Fa' },
      })
    }
  })
})
