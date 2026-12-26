import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchStoredFile } from '@/api/app'
import { saveChatwootConfig } from '@/api/chatwoot'
import {
  addDevice,
  checkDeviceProxy,
  generateDeviceApiKey,
  listDevices,
  logoutDevice,
  setDeviceProxy,
  updateDeviceWebhook,
} from '@/api/devices'
import { TransportGuardError } from '@/lib/api-error'
import { http } from '@/lib/http'
import { queryClient } from '@/lib/query-client'
import { useConnection } from '@/stores/connection'

function jsonResponse(config: InternalAxiosRequestConfig, results: unknown): AxiosResponse {
  return {
    data: { code: 'SUCCESS', message: 'ok', results },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

describe('credential transport on ordinary requests', () => {
  const originalAdapter = http.defaults.adapter

  afterEach(() => {
    http.defaults.adapter = originalAdapter
    useConnection.setState({
      baseUrl: null,
      username: null,
      password: null,
      allowInsecureHttp: false,
      connectionId: null,
      status: 'booting',
    })
  })

  it('does not send credentials to a remote HTTP server', async () => {
    let called = false
    const adapter: AxiosAdapter = async (config) => {
      called = true
      return jsonResponse(config, [])
    }
    http.defaults.adapter = adapter
    useConnection.setState({
      status: 'connected',
      baseUrl: 'http://example.com',
      username: 'user',
      password: 'secret',
      allowInsecureHttp: false,
      connectionId: 'conn',
    })

    await expect(listDevices()).rejects.toBeInstanceOf(TransportGuardError)
    await expect(listDevices()).rejects.toMatchObject({ code: 'INSECURE_TRANSPORT' })
    expect(called).toBe(false)
  })

  it('fetches protected QR codes and media only through the configured GOWA server', async () => {
    useConnection.setState({
      baseUrl: 'https://api.example.com/proxy',
      username: 'user',
      password: 'fixture',
      connectionId: 'conn',
    })
    const requests: string[] = []
    const file = new Blob(['fixture'])
    http.defaults.adapter = async (config) => {
      requests.push(http.getUri(config))
      expect(config.headers.Authorization).toBe('Basic ' + btoa('user:fixture'))
      expect(config.responseType).toBe('blob')
      return { ...jsonResponse(config, null), data: file }
    }
    const { signal } = new AbortController()
    expect(await fetchStoredFile('http://pod/wa/statics/qrcode/qr.png', '/wa', signal)).toBe(file)
    expect(await fetchStoredFile('statics/media/a%23b.jpg', '/wa', signal)).toBe(file)
    await expect(fetchStoredFile('https://other.example/devices', '/wa', signal)).rejects.toThrow()
    expect(requests).toEqual([
      'https://api.example.com/proxy/statics/qrcode/qr.png',
      'https://api.example.com/proxy/statics/media/a%23b.jpg',
    ])
  })

  it('protects device secrets without Basic Auth while allowing ordinary updates', async () => {
    let calls = 0
    http.defaults.adapter = async (config) => {
      calls++
      return jsonResponse(config, {})
    }
    useConnection.setState({
      status: 'connected',
      baseUrl: 'http://example.com',
      connectionId: 'conn',
      username: null,
      password: null,
      allowInsecureHttp: false,
    })
    const proxy = 'socks5://user:password@proxy.example:1080'
    const blocked = { code: 'INSECURE_TRANSPORT' }
    await expect(addDevice({ proxy_url: proxy })).rejects.toMatchObject(blocked)
    await expect(setDeviceProxy('a', proxy)).rejects.toMatchObject(blocked)
    await expect(checkDeviceProxy('a', proxy)).rejects.toMatchObject(blocked)
    await expect(
      updateDeviceWebhook('a', { webhook_headers: { Authorization: 'token' } }),
    ).rejects.toMatchObject(blocked)
    await expect(addDevice({ webhook_secret: 'secret' })).rejects.toMatchObject(blocked)
    await expect(generateDeviceApiKey('a', ['whatsapp:read'])).rejects.toMatchObject(blocked)
    await expect(logoutDevice('a', 'gowa_dev_fixture')).rejects.toMatchObject(blocked)
    expect(calls).toBe(0)
    await updateDeviceWebhook('a', { webhook_events: 'message', webhook_headers: {} })
    await setDeviceProxy('a', 'http://proxy.example:8080')
    useConnection.setState({ allowInsecureHttp: true })
    await checkDeviceProxy('a', proxy)
    expect(calls).toBe(3)
  })

  it('protects the Chatwoot API token on remote HTTP without Basic Auth', async () => {
    let calls = 0
    http.defaults.adapter = async (config) => {
      calls++
      return jsonResponse(config, {})
    }
    useConnection.setState({
      status: 'connected',
      baseUrl: 'http://example.com',
      connectionId: 'conn',
      username: null,
      password: null,
      allowInsecureHttp: false,
    })
    const config = {
      chatwoot_url: 'https://chatwoot.example',
      account_id: 1,
      inbox_id: 2,
      enabled: true,
    }
    await expect(
      saveChatwootConfig('a', { ...config, api_token: 'admin-token' }),
    ).rejects.toMatchObject({ code: 'INSECURE_TRANSPORT' })
    expect(calls).toBe(0)
    // No token: the server keeps the stored one, so nothing secret goes out.
    await saveChatwootConfig('a', config)
    expect(calls).toBe(1)
    useConnection.setState({ allowInsecureHttp: true })
    await saveChatwootConfig('a', { ...config, api_token: 'admin-token' })
    expect(calls).toBe(2)
  })

  it('sends credentials to loopback HTTP and to remote HTTP when allowed', async () => {
    const seen: string[] = []
    const adapter: AxiosAdapter = async (config) => {
      const authorization = config.headers?.Authorization ?? config.headers?.get?.('Authorization')
      seen.push(`${config.baseURL ?? ''} ${String(authorization ?? '')}`)
      return jsonResponse(config, [])
    }
    http.defaults.adapter = adapter

    useConnection.setState({
      status: 'connected',
      baseUrl: 'http://127.0.0.1:3000',
      username: 'user',
      password: 'secret',
      allowInsecureHttp: false,
      connectionId: 'conn',
    })
    await listDevices()

    useConnection.setState({
      baseUrl: 'http://example.com',
      allowInsecureHttp: true,
    })
    await listDevices()

    expect(seen[0]).toContain('http://127.0.0.1:3000')
    expect(seen[0]).toContain('Basic ')
    expect(seen[1]).toContain('http://example.com')
    expect(seen[1]).toContain('Basic ')
  })

  it('drops a response that arrives after the connection id changes', async () => {
    const adapter: AxiosAdapter = async (config) => {
      useConnection.setState({ connectionId: 'next' })
      return jsonResponse(config, [{ id: 'secret-device' }])
    }
    http.defaults.adapter = adapter
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://a.example',
      username: 'user',
      password: 'secret',
      allowInsecureHttp: false,
      connectionId: 'first',
    })

    await expect(listDevices()).rejects.toMatchObject({ code: 'STALE_CONNECTION' })
  })
})

describe('401 responses', () => {
  const originalAdapter = http.defaults.adapter

  function rejectWith401(data: unknown): AxiosAdapter {
    return async (config) => {
      const response = { data, status: 401, statusText: 'Unauthorized', headers: {}, config }
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response)
    }
  }

  afterEach(() => {
    http.defaults.adapter = originalAdapter
    useConnection.setState({
      baseUrl: null,
      username: null,
      password: null,
      connectionId: null,
      status: 'booting',
    })
  })

  function connect() {
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://a.example',
      username: 'user',
      password: 'secret',
      connectionId: 'conn',
    })
  }

  it('signs out when the server rejects the credentials', async () => {
    http.defaults.adapter = rejectWith401('Unauthorized')
    connect()

    await expect(listDevices()).rejects.toMatchObject({ status: 401 })
    expect(useConnection.getState().status).toBe('unauthorized')
  })

  it.each([{ code: 'INVALID_DEVICE_API_KEY' }, 'Unauthorized'])(
    'keeps the dashboard connected and never retries a rejected device key (%j)',
    async (data) => {
      const adapter = vi.fn(rejectWith401(data))
      http.defaults.adapter = adapter
      connect()

      await expect(logoutDevice('a', 'gowa_dev_fixture')).rejects.toMatchObject({ status: 401 })
      expect(adapter).toHaveBeenCalledTimes(1)
      expect(useConnection.getState().status).toBe('connected')
    },
  )

  it('rejects blank or malformed keys before sending any request', async () => {
    const adapter = vi.fn(rejectWith401('Unauthorized'))
    http.defaults.adapter = adapter
    connect()
    for (const key of ['', '   ', 'invalid', 'gowa_dev_bad key']) {
      await expect(logoutDevice('a', key)).rejects.toThrow()
    }
    expect(adapter).not.toHaveBeenCalled()
    expect(useConnection.getState().status).toBe('connected')
  })

  it('ignores a late 401 from a previous connection', async () => {
    http.defaults.adapter = rejectWith401('Unauthorized')
    connect()
    const pending = listDevices()
    useConnection.setState({ baseUrl: 'https://b.example', connectionId: 'next' })

    await expect(pending).rejects.toMatchObject({ code: 'STALE_CONNECTION' })
    expect(useConnection.getState().status).toBe('connected')
  })

  it('stays connected when the selected device is not connected', async () => {
    http.defaults.adapter = rejectWith401({
      code: 'AUTHENTICATION_ERROR',
      message: 'you are not connect to services server, please reconnect',
    })
    connect()

    await expect(listDevices()).rejects.toMatchObject({ code: 'AUTHENTICATION_ERROR' })
    expect(useConnection.getState().status).toBe('connected')
  })
})

describe('403 responses', () => {
  const originalAdapter = http.defaults.adapter

  afterEach(() => {
    http.defaults.adapter = originalAdapter
    queryClient.clear()
    useConnection.setState({ baseUrl: null, connectionId: null, status: 'booting' })
  })

  it('refreshes the registry when a device turns out to need its API key', async () => {
    const devices = ['devices', 'conn']
    let code = 'CROSS_SITE_REQUEST_BLOCKED'
    http.defaults.adapter = async (config) => {
      const response = { data: { code }, status: 403, statusText: '', headers: {}, config }
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response)
    }
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://a.example',
      connectionId: 'conn',
    })
    queryClient.setQueryData(devices, [])
    await expect(http.get('/chats')).rejects.toMatchObject({ code })
    expect(queryClient.getQueryState(devices)?.isInvalidated).toBe(false)
    code = 'ACCESS_DENIED'
    await expect(http.get('/chats')).rejects.toMatchObject({ code })
    expect(queryClient.getQueryState(devices)?.isInvalidated).toBe(true)
  })

  it('keeps one registry refresh running while a poll is refused repeatedly', async () => {
    http.defaults.adapter = async (config) => {
      const data = { code: 'ACCESS_DENIED' }
      const response = { data, status: 403, statusText: '', headers: {}, config }
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response)
    }
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://a.example',
      connectionId: 'conn',
    })
    const refresh = vi.fn(() => new Promise<never>(() => {}))
    const observer = new QueryObserver(queryClient, {
      queryKey: ['devices', 'conn'],
      queryFn: refresh,
      initialData: [],
      staleTime: Infinity,
    })
    const stop = observer.subscribe(() => {})
    await expect(http.get('/chats')).rejects.toMatchObject({ status: 403 })
    await expect(http.get('/chats')).rejects.toMatchObject({ status: 403 })
    stop()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
