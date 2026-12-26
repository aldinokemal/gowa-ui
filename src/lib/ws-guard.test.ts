import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWsStore, wsClient } from '@/lib/ws'
import { useConnection } from '@/stores/connection'
import { queryClient } from '@/lib/query-client'

class FakeSocket {
  static opened: string[] = []
  static current: FakeSocket
  onopen?: () => void
  onclose?: () => void
  send = vi.fn()
  constructor(url: string) {
    FakeSocket.opened.push(url)
    FakeSocket.current = this
  }
  close() {}
}

describe('websocket credential transport', () => {
  afterEach(() => {
    wsClient.setLocked(false)
    wsClient.stop()
    FakeSocket.opened = []
    vi.unstubAllGlobals()
    vi.useRealTimers()
    queryClient.clear()
    useConnection.setState({
      baseUrl: null,
      username: null,
      password: null,
      allowInsecureHttp: false,
      connectionId: null,
      status: 'unconfigured',
    })
  })

  it('does not open a credential-bearing remote ws connection unless insecure HTTP is allowed', () => {
    vi.stubGlobal('WebSocket', FakeSocket)
    useConnection.setState({
      status: 'connected',
      baseUrl: 'http://example.com',
      username: 'user',
      password: 'secret',
      allowInsecureHttp: false,
      connectionId: 'conn',
    })

    wsClient.sync()
    expect(FakeSocket.opened).toEqual([])
    expect(useWsStore.getState().status).toBe('disconnected')

    useConnection.setState({ allowInsecureHttp: true })
    wsClient.sync()
    expect(FakeSocket.opened).toHaveLength(1)
    expect(FakeSocket.opened[0]).toContain('ws://example.com/ws')
    expect(FakeSocket.opened[0]).toContain('authorization=')
  })

  it('refreshes only the current server capabilities when the socket reconnects', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('WebSocket', FakeSocket)
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://example.com',
      connectionId: 'one',
    })
    const current = ['app-info', 'one']
    const other = ['app-info', 'two']
    queryClient.setQueryData(current, { poll_vote: true })
    queryClient.setQueryData(other, { poll_vote: true })
    wsClient.sync()
    FakeSocket.current.onopen?.()
    expect(queryClient.getQueryState(current)?.isInvalidated).toBe(false)
    FakeSocket.current.onclose?.()
    vi.advanceTimersByTime(1_500)
    FakeSocket.current.onopen?.()
    expect(queryClient.getQueryState(current)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false)
  })

  it('stops retrying for a device with an API key and resumes after it is revoked', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('WebSocket', FakeSocket)
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://example.com',
      connectionId: 'one',
    })
    wsClient.sync()
    FakeSocket.current.onclose?.()
    wsClient.setLocked(true)
    expect(useWsStore.getState().status).toBe('disconnected')
    wsClient.sync()
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(1)
    wsClient.setLocked(false)
    expect(FakeSocket.opened).toHaveLength(2)
  })

  it('opens wss for an https server', () => {
    vi.stubGlobal('WebSocket', FakeSocket)
    useConnection.setState({
      status: 'connected',
      baseUrl: 'https://wa.example.com',
      username: 'user',
      password: 'secret',
      allowInsecureHttp: false,
      connectionId: 'conn',
    })

    wsClient.sync()
    expect(FakeSocket.opened[0]?.startsWith('wss://wa.example.com/ws')).toBe(true)
  })
})
