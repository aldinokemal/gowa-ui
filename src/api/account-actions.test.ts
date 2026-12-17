import { afterEach, expect, it, vi } from 'vitest'
import { createNewsletter, setNewsletterMute } from '@/api/newsletter'
import { removeAvatar } from '@/api/user'
import { http } from '@/lib/http'

const device = 'sales + support'
const config = { headers: { 'X-Device-Id': 'sales%20%2B%20support' } }
afterEach(() => vi.restoreAllMocks())

it('removes only the selected account’s avatar without a target or body', async () => {
  const request = vi.spyOn(http, 'delete').mockResolvedValue({ data: {} })
  await removeAvatar(device)
  expect(request).toHaveBeenCalledWith('/user/avatar', config)
})

it('returns the created channel and uses its full JID for both notification changes', async () => {
  const channel = { id: '120363024512399999@newsletter' }
  const request = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: channel } })
  const body = { name: 'News', description: 'Team events' }
  const created = await createNewsletter(body, device)
  expect(created).toEqual(channel)
  await setNewsletterMute(created.id, true, device)
  await setNewsletterMute(created.id, false, device)
  expect(request.mock.calls).toEqual([
    ['/newsletter/create', body, config],
    ['/newsletter/mute', { newsletter_id: channel.id }, config],
    ['/newsletter/unmute', { newsletter_id: channel.id }, config],
  ])
})
