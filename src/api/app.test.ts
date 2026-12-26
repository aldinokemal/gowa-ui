import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchStoredFile, passkeyConfirm } from '@/api/app'
import { http } from '@/lib/http'
import { useConnection } from '@/stores/connection'

describe('protected pairing QR', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps the signature and uses the pairing key only on the original server and QR path', async () => {
    const session = { deviceId: 'a b', apiKey: 'gowa_dev_fixture', connectionId: 'first' }
    const { signal } = new AbortController()
    const path = '/statics/qrcode/qr.png?device_id=a+b&sig=test'
    const connection = useConnection.getState()
    const getState = vi
      .spyOn(useConnection, 'getState')
      .mockReturnValue({ ...connection, connectionId: 'first' })
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: new Blob(['fixture']) })
    await fetchStoredFile('https://pod.invalid/base' + path, '/base', signal, session)
    expect(get).toHaveBeenCalledWith(path, {
      responseType: 'blob',
      signal,
      headers: { Authorization: 'Bearer gowa_dev_fixture', 'X-Device-Id': 'a%20b' },
    })
    await expect(fetchStoredFile('/statics/media/file', '', signal, session)).rejects.toThrow()
    getState.mockReturnValue({ ...connection, connectionId: 'second' })
    await expect(fetchStoredFile(path, '', signal, session)).rejects.toMatchObject({
      code: 'STALE_CONNECTION',
    })
    expect(get).toHaveBeenCalledTimes(1)
  })
})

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
