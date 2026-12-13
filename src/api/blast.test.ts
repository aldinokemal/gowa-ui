import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/lib/http'
import { useConnection } from '@/stores/connection'
import {
  blastAction,
  createBlast,
  getBlast,
  listBlasts,
  listRecipients,
  previewBlast,
  type BlastDraft,
} from './blast'

const scope = { connectionId: 'server', device: 'branch/a' }
const headers = { 'X-Device-Id': 'branch%2Fa' }
const csv = new File(['phone,name\r\n'], 'contacts.csv')
const draft: BlastDraft = {
  name: 'Reminder',
  message_type: 'text',
  template: 'Hi {{name}}',
  interval_seconds: 2,
  timezone: 'Asia/Jakarta',
}
const original = useConnection.getState()
beforeEach(() => useConnection.setState({ connectionId: scope.connectionId }))
afterEach(() => {
  vi.restoreAllMocks()
  useConnection.setState(original)
})

describe('Blast REST requests', () => {
  it('sends only the file for the header check, then the full draft without a schedule', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: { valid: 1 } } })
    expect(await previewBlast(scope, csv)).toEqual({ valid: 1 })
    expect(post).toHaveBeenCalledWith('/send/blasts/preview', expect.any(FormData), { headers })
    expect([...(post.mock.calls[0][1] as FormData).keys()]).toEqual(['recipients_csv'])
    await previewBlast(scope, csv, draft)
    expect(Object.fromEntries(post.mock.calls[1][1] as FormData)).toEqual({
      recipients_csv: csv,
      name: 'Reminder',
      message_type: 'text',
      template: 'Hi {{name}}',
      interval_seconds: '2',
    })
  })
  it.each(['image', 'video', 'file'] as const)(
    'shares one %s and a one-time schedule, reusing the key on retry',
    async (message_type) => {
      const upload = new File(['example'], 'sample')
      const scheduled_at = '2030-01-01T02:00:00.000Z'
      const media = { ...draft, message_type, upload, scheduled_at }
      const post = vi
        .spyOn(http, 'post')
        .mockRejectedValueOnce(new Error('timeout'))
        .mockResolvedValue({ data: { results: { id: 'id' } } })
      await expect(createBlast(scope, csv, media, 'retry')).rejects.toThrow('timeout')
      expect(await createBlast(scope, csv, media, 'retry')).toEqual({ id: 'id' })
      for (const [url, body, config] of post.mock.calls) {
        expect(url).toBe('/send/blasts')
        expect(config?.headers).toEqual({ ...headers, 'Idempotency-Key': 'retry' })
        expect(Object.fromEntries(body as FormData)).toEqual({
          recipients_csv: csv,
          name: 'Reminder',
          message_type,
          template: draft.template,
          interval_seconds: '2',
          scheduled_at,
          timezone: draft.timezone,
          [message_type]: upload,
        })
      }
    },
  )
  it('pins list, details and all actions to the selected device', async () => {
    const page = { data: [], pagination: { limit: 25, offset: 25, total: 25 } }
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: page } })
    const post = vi
      .spyOn(http, 'post')
      .mockResolvedValue({ data: { results: { status: 'paused' } } })
    expect(await listBlasts(scope, 'queued', 25)).toEqual(page)
    expect(get).toHaveBeenLastCalledWith('/send/blasts', {
      headers,
      params: { status: 'queued', limit: 25, offset: 25 },
    })
    await getBlast(scope, 'a/b')
    expect(get).toHaveBeenLastCalledWith('/send/blasts/a%2Fb', { headers })
    await listRecipients(scope, 'a/b', 'failed', 25)
    expect(get).toHaveBeenLastCalledWith('/send/blasts/a%2Fb/recipients', {
      headers,
      params: { status: 'failed', limit: 25, offset: 25 },
    })
    for (const action of ['pause', 'resume', 'cancel'] as const) {
      await blastAction(scope, 'a/b', action)
      expect(post).toHaveBeenLastCalledWith('/send/blasts/a%2Fb/' + action, undefined, { headers })
    }
  })
  it('rejects stale actions before sending to a different server', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: {} })
    useConnection.setState({ connectionId: 'other' })
    await expect(blastAction(scope, 'id', 'pause')).rejects.toThrow('Connection changed')
    expect(post).not.toHaveBeenCalled()
  })
})
