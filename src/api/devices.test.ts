import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkDeviceProxy,
  generateDeviceApiKey,
  getDeviceProxy,
  getDeviceWebhook,
  listDevices,
  loginDeviceWithCode,
  revokeDeviceApiKey,
  rotateDeviceApiKey,
  setDeviceProxy,
  updateDeviceWebhook,
} from '@/api/devices'
import { headerRows, headersFromRows, webhookPatch } from '@/features/devices/webhook-headers'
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

  it('opts in to sender references and API key scopes on every registry page', async () => {
    const get = vi.spyOn(http, 'get').mockImplementation(async (_url, config) => {
      if (!config?.params) throw new Error('Missing page parameters')
      const { offset, limit, include_sender_ref } = config.params as {
        offset: number
        limit: number
        include_sender_ref?: boolean
      }
      const data = devices
        .slice(offset, offset + limit)
        .map((slot) => (include_sender_ref ? { ...slot, sender_ref: 'sender-' + slot.id } : slot))
      return { data: { results: { data, pagination: { limit, offset, total: devices.length } } } }
    })
    const first = await listDevices()
    const last = await listDevices(nextListOffset(first))
    const optIn = { include_sender_ref: true, include_api_key_scopes: true }
    expect(get.mock.calls).toEqual([
      ['/devices', { params: { limit: 25, offset: 0, ...optIn } }],
      ['/devices', { params: { limit: 25, offset: 25, ...optIn } }],
    ])
    expect(first.data[0].sender_ref).toBe('sender-slot-1')
    expect(last.data[0].sender_ref).toBe('sender-slot-26')
  })

  it('surfaces a malformed v10 response instead of treating it as a complete v9 array', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ data: { results: { data: devices } } })
    await expect(listDevices()).rejects.toThrow()
  })
})

describe('pairing by phone', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps the phone out of the URL when supported and preserves the legacy query otherwise', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: {} } })
    const headers = { 'X-Device-Id': 'a%20b' }
    await loginDeviceWithCode('a b', '62812', true)
    expect(post).toHaveBeenLastCalledWith(
      '/devices/a%20b/login/code',
      { phone: '62812' },
      { headers },
    )
    await loginDeviceWithCode('a b', '62812', false)
    expect(post).toHaveBeenLastCalledWith('/devices/a%20b/login/code', undefined, {
      headers,
      params: { phone: '62812' },
    })
  })
})

describe('device API keys', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends the chosen scopes to the encoded device path and returns the new key', async () => {
    const issued = { device_id: 'a b', api_key: 'gowa_dev_sample', scopes: ['whatsapp:read'] }
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: issued } })
    expect(await generateDeviceApiKey('a b', issued.scopes)).toEqual(issued)
    expect(post).toHaveBeenLastCalledWith('/devices/a%20b/api-key', { scopes: issued.scopes })
    expect(await rotateDeviceApiKey('a b', issued.scopes)).toEqual(issued)
    expect(post).toHaveBeenLastCalledWith('/devices/a%20b/api-key/rotate', {
      scopes: issued.scopes,
    })
  })

  it('revokes without a body', async () => {
    const remove = vi.spyOn(http, 'delete').mockResolvedValue({ data: { results: null } })
    await revokeDeviceApiKey('a b')
    expect(remove).toHaveBeenCalledWith('/devices/a%20b/api-key')
  })
})

describe('device proxy', () => {
  afterEach(() => vi.restoreAllMocks())

  const settings = {
    device_id: 'a b',
    proxy_url: 'socks5://user:***@host:1080',
    effective_proxy_url: 'socks5://user:***@host:1080',
    reconnected: false,
  }

  it('reads the masked proxy from the encoded device path', async () => {
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: { results: settings } })
    expect(await getDeviceProxy('a b')).toEqual(settings)
    expect(get).toHaveBeenCalledWith('/devices/a%20b/proxy')
  })

  it('sends an empty proxy_url to return to the global proxy', async () => {
    const put = vi
      .spyOn(http, 'put')
      .mockResolvedValue({ data: { results: { ...settings, proxy_url: '', reconnected: true } } })
    expect((await setDeviceProxy('a b', '')).reconnected).toBe(true)
    expect(put).toHaveBeenCalledWith('/devices/a%20b/proxy', { proxy_url: '' })
  })

  it('checks the current proxy without a body and a candidate with one', async () => {
    const check = { proxy_url: '', reachable: false, latency_ms: 12, error: 'timeout' }
    const post = vi.spyOn(http, 'post').mockResolvedValue({ data: { results: check } })
    expect(await checkDeviceProxy('a')).toEqual(check)
    expect(post).toHaveBeenLastCalledWith('/devices/a/proxy/check', undefined)
    await checkDeviceProxy('a', 'http://host:8080')
    expect(post).toHaveBeenLastCalledWith('/devices/a/proxy/check', {
      proxy_url: 'http://host:8080',
    })
  })
})

describe('device webhook headers', () => {
  afterEach(() => vi.restoreAllMocks())

  const initial = {
    device_id: 'a',
    webhook_url: 'https://one.example',
    webhook_secret_set: true,
    webhook_headers_set: true,
    webhook_events: 'message',
    webhook_insecure_skip_verify: false,
  }
  const draft = {
    webhook_url: initial.webhook_url,
    webhook_secret: '',
    webhook_headers: {},
    webhook_events: initial.webhook_events,
    webhook_insecure_skip_verify: false,
  }

  it('keeps write-only credentials until explicitly removed or the destination changes', () => {
    expect(webhookPatch(initial, draft)).toEqual({})
    expect(webhookPatch(initial, { ...draft, webhook_events: '' })).toEqual({ webhook_events: '' })
    expect(webhookPatch(initial, { ...draft, removeSecret: true, removeHeaders: true })).toEqual({
      webhook_secret: '',
      webhook_headers: {},
    })
    expect(webhookPatch(initial, { ...draft, webhook_url: '' })).toEqual({ webhook_url: '' })
  })

  it('only sends a new credential with its intended destination', () => {
    const webhook_headers = { Authorization: 'Bearer new' }
    expect(webhookPatch(initial, { ...draft, webhook_headers })).toEqual({
      webhook_url: initial.webhook_url,
      webhook_headers,
    })
    expect(webhookPatch(initial, { ...draft, webhook_secret: 'new' })).toEqual({
      webhook_url: initial.webhook_url,
      webhook_secret: 'new',
    })
  })

  it('does not pin a URL for unchanged returned credentials', () => {
    const headers = { Authorization: 'old', Tenant: '7' }
    const config = { ...initial, webhook_headers: headers, webhook_secret: 'old' }
    const form = {
      ...draft,
      webhook_headers: { Tenant: '7', Authorization: 'old' },
      webhook_secret: 'old',
    }
    expect(webhookPatch(config, { ...form, webhook_events: 'call' })).toEqual({
      webhook_events: 'call',
    })
    expect(webhookPatch(config, { ...form, webhook_url: 'https://new.example' })).toEqual({
      webhook_url: 'https://new.example',
    })
    expect(
      webhookPatch(config, {
        ...form,
        webhook_url: 'https://new.example',
        webhook_headers: { ...headers, Tenant: '8' },
      }),
    ).toEqual({ webhook_url: 'https://new.example', webhook_headers: { Tenant: '8' } })
  })

  it('clears legacy credentials on a destination change and accepts replacements', () => {
    const legacy = {
      ...draft,
      device_id: 'a',
      webhook_secret: 'old',
      webhook_headers: { Authorization: 'old' },
    }
    const changed = { ...legacy, webhook_url: 'https://new.example' }
    expect(webhookPatch(legacy, changed)).toMatchObject({ webhook_secret: '', webhook_headers: {} })
    expect(webhookPatch(legacy, { ...changed, webhook_secret: 'new' })).toMatchObject({
      webhook_secret: 'new',
    })
  })

  it('round-trips headers from GET back into the PATCH body', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({
      data: {
        results: {
          device_id: 'a',
          webhook_url: 'https://one.example,https://two.example',
          webhook_secret: '',
          webhook_events: '',
          webhook_insecure_skip_verify: false,
          webhook_headers: { Authorization: 'Bearer t', 'X-Tenant': '7' },
        },
      },
    })
    const patch = vi.spyOn(http, 'patch').mockResolvedValue({ data: { results: {} } })
    const config = await getDeviceWebhook('a')
    const rows = [...headerRows(config.webhook_headers), { name: '  ', value: 'dropped' }]
    await updateDeviceWebhook(
      'a',
      webhookPatch(config, {
        webhook_url: config.webhook_url,
        webhook_headers: headersFromRows(rows),
      }),
    )
    expect(patch).toHaveBeenCalledWith('/devices/a/webhook', {
      webhook_url: 'https://one.example,https://two.example',
      webhook_headers: { Authorization: 'Bearer t', 'X-Tenant': '7' },
    })
  })

  it('treats a missing or null header map as no rows', () => {
    expect(headerRows(undefined)).toEqual([])
    expect(headerRows(null)).toEqual([])
    expect(headersFromRows([])).toEqual({})
  })
})
