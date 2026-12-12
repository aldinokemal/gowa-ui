import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { passkeyConfirm } from '@/api/app'
import { http } from '@/lib/http'

function notFound() {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('Not Found', 'ERR_BAD_REQUEST', config, undefined, {
    status: 404,
    statusText: 'Not Found',
    headers: {},
    config,
    data: {},
  })
}

describe('passkey confirmation', () => {
  afterEach(() => vi.restoreAllMocks())

  it('uses the device route on a version 10 server', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: {} })
    await passkeyConfirm('office/b')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/devices/office%2Fb/passkey/confirm', undefined, {
      headers: { 'X-Device-Id': 'office%2Fb' },
    })
  })

  it('falls back to the header route on a version 9 server', async () => {
    const post = vi
      .spyOn(http, 'post')
      .mockRejectedValueOnce(notFound())
      .mockResolvedValue({ data: {} })
    await passkeyConfirm('office/b')
    expect(post).toHaveBeenLastCalledWith('/app/passkey/confirm', undefined, {
      headers: { 'X-Device-Id': 'office%2Fb' },
    })
  })

  it('does not retry other failures', async () => {
    const post = vi.spyOn(http, 'post').mockRejectedValueOnce(new Error('boom'))
    await expect(passkeyConfirm('office/b')).rejects.toThrow('boom')
    expect(post).toHaveBeenCalledTimes(1)
  })
})
