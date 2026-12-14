import { CancelledError, QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetRemovedDevice } from '@/hooks/use-devices'
import { http } from '@/lib/http'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'
import { pollInterval } from './draft'
import { blastScope, readBlastPage, runBlastAction } from './monitor'

const slot = {
  id: 'sales',
  state: 'logged_in' as const,
  created_at: '2026-12-01T00:00:00Z',
  jid: '12025550101@s.whatsapp.net',
  sender_ref: 'sender-a',
}
const scope = blastScope('server', slot)
const original = useConnection.getState()
const pageKey = (status: string, offset = 0) => ['blasts', scope, 'job', status, offset, 'server']
const fetchPage = (client: QueryClient, status = 'all') =>
  client.fetchQuery({
    queryKey: pageKey(status),
    queryFn: (ctx) => readBlastPage(scope, 'job', status, 0, ctx),
  })

afterEach(() => {
  vi.restoreAllMocks()
  useConnection.setState(original)
})

describe('Blast monitoring', () => {
  it('changes scope only for a different account or slot generation and evicts a deleted alias', () => {
    expect(blastScope('server', { ...slot, state: 'disconnected' })).toEqual(scope)
    expect(blastScope('server', { ...slot, display_name: 'Reconnected' })).toEqual(scope)
    expect(blastScope('server', { ...slot, sender_ref: 'sender-b' })).not.toEqual(scope)
    expect(blastScope('server', { ...slot, sender_ref: undefined })).not.toEqual(scope)
    expect(blastScope('server', { ...slot, jid: undefined })).not.toEqual(scope)
    expect(blastScope('server', { ...slot, jid: 'sender-b' })).not.toEqual(scope)
    expect(blastScope('server', { ...slot, created_at: '2026-12-02' })).not.toEqual(scope)
    const client = new QueryClient()
    const key = ['blasts', scope, 'job', 'all', 0, 'server']
    const sibling = ['blasts', { ...scope, device: 'other' }]
    client.setQueryData(key, ['private message'])
    client.setQueryData(sibling, ['other'])
    const selectDevice = vi.fn()
    vi.spyOn(useDeviceStore, 'getState').mockReturnValue({
      selectedDeviceId: slot.id,
      selectDevice,
    })
    forgetRemovedDevice(client, slot.id)
    expect(selectDevice).toHaveBeenCalledWith(null)
    expect(client.getQueryData(key)).toBeUndefined()
    expect(client.getQueryData(sibling)).toEqual(['other'])
    client.clear()
  })

  it.each(['running', 'completed'])(
    'keeps the %s summary and retries a failed page',
    async (status) => {
      useConnection.setState({ connectionId: scope.connectionId })
      const blast = { id: 'job', status, sending: 0 }
      const get = vi
        .spyOn(http, 'get')
        .mockResolvedValueOnce({ data: { results: blast } })
        .mockRejectedValueOnce({ status: 502, code: 'GATEWAY', message: 'Unavailable' })
        .mockResolvedValueOnce({ data: { results: blast } })
        .mockResolvedValueOnce({ data: { results: { data: [{ row: 2 }] } } })
      const client = new QueryClient()
      const failed = await fetchPage(client)
      expect(failed.blasts).toEqual([blast])
      expect(failed.error?.status).toBe(502)
      expect(pollInterval(failed.blasts, 'job', 'all', failed.error?.status)).toBe(2000)
      const result = await fetchPage(client)
      client.clear()
      expect(result.recipients).toEqual([{ row: 2 }])
      expect(result.error).toBeUndefined()
      expect(get.mock.calls.map(([path]) => path)).toEqual([
        '/send/blasts/job',
        '/send/blasts/job/recipients',
        '/send/blasts/job',
        '/send/blasts/job/recipients',
      ])
    },
  )

  it('keeps polling when the initial summary failed before there were rows', () => {
    expect(pollInterval([], 'job', 'all', 502)).toBe(2000)
    expect(pollInterval([], 'job', 'all', 0)).toBe(2000)
  })

  it.each(['summary', 'recipients'])(
    'evicts every filter and page after a %s 404',
    async (step) => {
      useConnection.setState({ connectionId: scope.connectionId })
      const client = new QueryClient()
      const sibling = ['blasts', scope, 'other-job', 'all', 0, 'server']
      for (const key of [pageKey('all'), pageKey('sent'), pageKey('sent', 25), sibling]) {
        client.setQueryData(key, { recipients: [{ message: 'private' }] })
      }
      const get = vi.spyOn(http, 'get')
      if (step === 'recipients') get.mockResolvedValueOnce({ data: { results: { id: 'job' } } })
      get.mockRejectedValueOnce({ status: 404, code: 'NOT_FOUND', message: 'Blast not found' })
      const data = await fetchPage(client, 'sent')
      expect(client.getQueryData(pageKey('sent'))).toMatchObject({ blasts: [], recipients: [] })
      expect(pollInterval(data.blasts, 'job', 'all', data.error?.status)).toBe(false)
      expect(client.getQueryData(pageKey('sent', 25))).toBeUndefined()
      expect(client.getQueryData(sibling)).toBeDefined()
      get.mockRejectedValueOnce({ status: 502, code: 'GATEWAY', message: 'Unavailable' })
      await expect(fetchPage(client)).rejects.toMatchObject({ status: 502 })
      expect(client.getQueryData(pageKey('all'))).toBeUndefined()
      client.clear()
    },
  )

  it('clears visible rows if another filter returns a late 404', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const visible = new QueryObserver(client, {
      queryKey: pageKey('all'),
      initialData: { recipients: [{ message: 'private' }] },
      staleTime: Infinity,
    })
    const unsubscribe = visible.subscribe(() => {})
    vi.spyOn(http, 'get').mockRejectedValueOnce({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Blast not found',
    })
    await fetchPage(client, 'sent')
    expect(visible.getCurrentResult().data).toMatchObject({
      recipients: [],
      error: { status: 404 },
    })
    unsubscribe()
    client.clear()
  })

  it.each([502, 200])(
    'honors a cancelled poll’s 404 when the same page refetches with %i',
    async (status) => {
      useConnection.setState({ connectionId: scope.connectionId })
      const client = new QueryClient()
      const queryKey = pageKey('all')
      client.setQueryData(queryKey, {
        blasts: [{ id: 'job' }],
        recipients: [{ message: 'private' }],
      })
      const observer = new QueryObserver(client, {
        queryKey,
        queryFn: (ctx) => readBlastPage(scope, 'job', 'all', 0, ctx),
        staleTime: Infinity,
        retry: false,
      })
      const unsubscribe = observer.subscribe(() => {})
      const get = vi.spyOn(http, 'get').mockRejectedValueOnce({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Blast not found',
      })
      if (status === 502)
        get.mockRejectedValueOnce({ status, code: 'GATEWAY', message: 'Unavailable' })
      else
        get
          .mockResolvedValueOnce({ data: { results: { id: 'job' } } })
          .mockResolvedValueOnce({ data: { results: { data: [{ message: 'private' }] } } })
      const poll = observer.refetch()
      const refresh = client.invalidateQueries({ queryKey: ['blasts', scope] })
      expect(get).toHaveBeenCalledTimes(2)
      await Promise.all([poll, refresh])
      expect(observer.getCurrentResult().data).toMatchObject({
        blasts: [],
        recipients: [],
        error: { status: 404 },
      })
      unsubscribe()
      client.clear()
    },
  )

  it('drops all jobs and interrupted reads for a missing device only on its own server', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const overview = ['blasts', scope, undefined, 'all', 0, 'server']
    const otherJob = ['blasts', scope, 'other', 'all', 0, 'server']
    const sibling = ['blasts', { ...scope, device: 'other' }]
    const anotherServer = ['blasts', { ...scope, connectionId: 'other' }]
    for (const key of [overview, otherJob, sibling, anotherServer])
      client.setQueryData(key, ['private'])
    let finish!: (value: string) => void
    const delayed = new Promise<string>((resolve) => {
      finish = resolve
    })
    const lateRead = client.fetchQuery({ queryKey: otherJob, queryFn: () => delayed })
    const cancelled = expect(lateRead).rejects.toBeInstanceOf(CancelledError)
    vi.spyOn(http, 'get').mockRejectedValueOnce({
      status: 404,
      code: 'DEVICE_NOT_FOUND',
      message: 'Device not found',
    })
    await fetchPage(client)
    finish('private')
    await cancelled
    expect(client.getQueryData(otherJob)).toBeUndefined()
    expect(client.getQueryData(overview)).toBeUndefined()
    expect(client.getQueryData(sibling)).toBeDefined()
    expect(client.getQueryData(anotherServer)).toBeDefined()
    client.clear()
  })

  it('forgets the old overview and other jobs when a previously listed job disappears', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const overview = ['blasts', scope, undefined, 'all', 0, 'server']
    const second = ['blasts', scope, 'second', 'all', 0, 'server']
    const registry = ['devices', scope.connectionId]
    client.setQueryData(registry, { pages: [{ data: [slot] }] })
    client.setQueryData(overview, { blasts: [{ id: 'job' }, { id: 'second' }] })
    client.setQueryData(second, { recipients: [{ message: 'old private row' }] })
    vi.spyOn(http, 'get')
      .mockRejectedValueOnce({ status: 404, code: 'NOT_FOUND', message: 'Blast not found' })
      .mockRejectedValueOnce({ status: 502, code: 'GATEWAY', message: 'Unavailable' })
    await fetchPage(client)
    expect(client.getQueryState(registry)?.isInvalidated).toBe(true)
    expect(client.getQueryData(overview)).toBeUndefined()
    await expect(
      client.fetchQuery({
        queryKey: second,
        queryFn: (ctx) => readBlastPage(scope, 'second', 'all', 0, ctx),
      }),
    ).rejects.toMatchObject({ status: 502 })
    expect(client.getQueryData(second)).toBeUndefined()
    client.clear()
  })

  it('leaves a replacement slot and its active reads untouched on a late device 404', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const next = blastScope('server', { ...slot, created_at: '2026-12-02T00:00:00Z' })
    const overview = ['blasts', next, undefined, 'all', 0, 'server']
    const fresh = { blasts: [{ id: 'new', status: 'running' }], recipients: [] }
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(http, 'get').mockRejectedValueOnce({
      status: 404,
      code: 'DEVICE_NOT_FOUND',
      message: 'Old slot gone',
    })
    const observer = new QueryObserver(client, {
      queryKey: overview,
      initialData: fresh,
      queryFn: async () => {
        await held
        return fresh
      },
    })
    const unsubscribe = observer.subscribe(() => {})
    await fetchPage(client)
    expect(observer.getCurrentResult().data).toEqual(fresh)
    expect(observer.getCurrentResult().isFetching).toBe(true)
    release()
    unsubscribe()
    client.clear()
  })

  it('publishes the confirmed action before refresh and rejects stale polls after a 502', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const paused = { id: 'job', status: 'paused' }
    const resumed = { ...paused, status: 'queued' }
    const previous = { blasts: [paused], recipients: [{ row: 2, message: 'last page' }] }
    const overview = ['blasts', scope, undefined, 'all', 0, 'server']
    client.setQueryData(overview, { blasts: [paused, { id: 'other' }] })
    vi.spyOn(http, 'post').mockResolvedValueOnce({ data: { results: resumed } })
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const oldOverview = client.fetchQuery({
      queryKey: overview,
      queryFn: async () => {
        await held
        return { blasts: [paused] }
      },
    })
    const queryFn = vi
      .fn()
      .mockImplementationOnce(async () => {
        await held
        return previous
      })
      .mockImplementationOnce(async () => {
        await held
        throw { status: 502 }
      })
    const observer = new QueryObserver(client, {
      queryKey: pageKey('all'),
      initialData: previous,
      queryFn,
      retry: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    await runBlastAction(client, scope, 'job', 'resume')
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(observer.getCurrentResult().isFetching).toBe(true)
    expect(observer.getCurrentResult().data).toEqual({ ...previous, blasts: [resumed] })
    expect(client.getQueryState(overview)?.fetchStatus).toBe('idle')
    release()
    await oldOverview
    await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true))
    expect(observer.getCurrentResult().data).toEqual({ ...previous, blasts: [resumed] })
    expect(client.getQueryData(overview)).toEqual({ blasts: [resumed, { id: 'other' }] })
    unsubscribe()
    client.clear()
  })

  it('retains the last successful rows during temporary recipient errors without a 404', async () => {
    useConnection.setState({ connectionId: scope.connectionId })
    const client = new QueryClient()
    const cached = { recipients: [{ message: 'private' }], pagination: { total: 30 } }
    client.setQueryData(pageKey('all'), cached)
    vi.spyOn(http, 'get')
      .mockResolvedValueOnce({ data: { results: { id: 'job' } } })
      .mockRejectedValueOnce({ status: 502, code: 'GATEWAY', message: 'Unavailable' })
    expect(await fetchPage(client)).toMatchObject({ ...cached, error: { status: 502 } })
    client.clear()
  })
})
