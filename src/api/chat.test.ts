import { afterEach, expect, it, vi } from 'vitest'
import {
  createLabel,
  deleteLabel,
  getChatMessages,
  labelChat,
  listChats,
  listLabels,
  setChatMute,
  updateLabel,
} from '@/api/chat'
import { http } from '@/lib/http'

const device = 'sales + support'
const headers = { 'X-Device-Id': 'sales%20%2B%20support' }
const label = { id: '7', name: 'Lead', color: 0, type: 'CUSTOM' }

afterEach(() => vi.restoreAllMocks())

it('pages labels and combines the label filter with existing chat filters on the same device', async () => {
  const page = { data: [label], pagination: { limit: 100, offset: 100, total: 101 } }
  const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: page } })
  expect(await listLabels(device, 100)).toEqual(page)
  expect(get).toHaveBeenCalledWith('/labels', { params: { limit: 100, offset: 100 }, headers })

  const params = { label_id: label.id, search: 'Team', has_media: true, offset: 25 }
  await listChats(params, device)
  expect(get).toHaveBeenCalledWith('/chats', {
    params: { ...params, include_labels: true },
    headers,
  })
})

it('requests label IDs on unfiltered chats and their message pages', async () => {
  const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: {} } })
  await listChats({}, device)
  await getChatMessages('123@lid', { offset: 30, is_from_me: false }, device)

  expect(get).toHaveBeenCalledWith('/chats', { params: { include_labels: true }, headers })
  expect(get).toHaveBeenCalledWith('/chat/123%40lid/messages', {
    params: { offset: 30, is_from_me: false, include_labels: true },
    headers,
  })
})

it('pins label management to the device and preserves a color-only change to zero', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: label } })
  const patch = vi.spyOn(http, 'patch').mockResolvedValue({ data: { results: label } })
  const remove = vi.spyOn(http, 'delete').mockResolvedValue({ data: {} })
  const body = { name: 'Lead', color: 0 }
  expect(await createLabel(device, body)).toEqual(label)
  expect(post).toHaveBeenCalledWith('/labels', body, { headers })
  await updateLabel(device, label.id, { color: 0 })
  expect(patch).toHaveBeenCalledWith('/labels/7', { color: 0 }, { headers })
  await deleteLabel(device, label.id)
  expect(remove).toHaveBeenCalledWith('/labels/7', { headers })
})

it.each([true, false])('sends explicit labeled=%s for the selected chat', async (labeled) => {
  const post = vi.spyOn(http, 'post').mockResolvedValue({ data: {} })
  await labelChat(device, '123@lid', label.id, labeled)
  expect(post).toHaveBeenCalledWith(
    '/chat/123%40lid/label',
    { label_id: '7', labeled },
    { headers },
  )
})

it('distinguishes permanent mute from unmute and pins requests to the selected device', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue({ data: {} })
  await setChatMute('123@g.us', 28_800, device)
  await setChatMute('123@lid', 604_800, device)
  await setChatMute('123@s.whatsapp.net', 0, device)
  await setChatMute('123@s.whatsapp.net', 'unmute', device)
  expect(post.mock.calls).toEqual([
    ['/chat/123%40g.us/mute', { muted: true, duration_seconds: 28800 }, { headers }],
    ['/chat/123%40lid/mute', { muted: true, duration_seconds: 604800 }, { headers }],
    ['/chat/123%40s.whatsapp.net/mute', { muted: true, duration_seconds: 0 }, { headers }],
    ['/chat/123%40s.whatsapp.net/mute', { muted: false }, { headers }],
  ])
})
