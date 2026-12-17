import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConnection } from '@/stores/connection'
import { BrowserVideo, videoUnavailable } from './browser-video'

const sps = [0, 0, 0, 1, 0x67, 42]
const pps = [0, 0, 1, 0x68, 43]
const idr = [0, 0, 0, 1, 0x65, 44]
const delta = [0, 0, 1, 0x41, 45]
const idrAU = [...sps, ...pps, ...idr]

function fixture() {
  const instances: { socket?: FakeSocket; encoder?: FakeEncoder; decoder?: FakeDecoder } = {}
  const closeFrame = vi.fn()
  class FakeSocket {
    static OPEN = 1
    readyState = 1
    bufferedAmount = 0
    url: string
    onopen?: () => void
    onmessage?: (message: { data: ArrayBuffer | string }) => void
    onclose?: () => void
    send = vi.fn()
    close = vi.fn()
    constructor(url: string) {
      instances.socket = this
      this.url = url
    }
    message(data: number[] | string) {
      this.onmessage?.({ data: typeof data === 'string' ? data : new Uint8Array(data).buffer })
    }
  }
  class FakeEncoder {
    encodeQueueSize = 0
    init: VideoEncoderInit
    configure = vi.fn()
    close = vi.fn()
    encode = vi.fn()
    constructor(init: VideoEncoderInit) {
      instances.encoder = this
      this.init = init
    }
    output(timestamp: number, key: boolean) {
      const bytes = key ? idrAU : delta
      this.init.output({
        timestamp,
        type: key ? 'key' : 'delta',
        byteLength: bytes.length,
        copyTo: (out: Uint8Array) => out.set(bytes),
      } as EncodedVideoChunk)
    }
  }
  class FakeDecoder {
    decodeQueueSize = 0
    init: VideoDecoderInit
    configure = vi.fn()
    close = vi.fn()
    decode = vi.fn()
    constructor(init: VideoDecoderInit) {
      instances.decoder = this
      this.init = init
    }
  }
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('VideoEncoder', FakeEncoder)
  vi.stubGlobal('VideoDecoder', FakeDecoder)
  vi.stubGlobal(
    'VideoFrame',
    class {
      timestamp?: number
      close = closeFrame
      constructor(_: unknown, init: VideoFrameInit) {
        this.timestamp = init.timestamp
      }
    },
  )
  vi.stubGlobal(
    'EncodedVideoChunk',
    class {
      constructor(init: EncodedVideoChunkInit) {
        Object.assign(this, init)
      }
    },
  )
  vi.stubGlobal('MediaStream', class {})
  const capture = { drawImage: vi.fn(), fillRect: vi.fn() }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => capture }) })
  const remote = {
    canvas: { width: 0, height: 0 },
    rotate: vi.fn(),
    setTransform: vi.fn(),
    drawImage: vi.fn(),
  }
  const camera = { enabled: true, readyState: 'live', stop: vi.fn() }
  const local = { readyState: 2, videoWidth: 640, videoHeight: 360, play: async () => {} }
  const failure = vi.fn()
  const picture = vi.fn()
  const video = new BrowserVideo(camera as unknown as MediaStreamTrack)
  video.connect('desk +1', 'fake/id', 'one-time', failure)
  const detach = video.attach(
    local as unknown as HTMLVideoElement,
    { getContext: () => remote } as unknown as HTMLCanvasElement,
    picture,
  )
  return {
    socket: instances.socket!,
    encoder: instances.encoder!,
    get decoder() {
      return instances.decoder!
    },
    closeFrame,
    camera,
    capture,
    remote,
    video,
    failure,
    picture,
    detach,
  }
}

describe('browser video with synthetic media', () => {
  const original = useConnection.getState()
  beforeEach(() => {
    useConnection.setState({
      baseUrl: 'https://server.example/gowa',
      username: 'desk',
      password: 'p:ass',
    })
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('isSecureContext', true)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    useConnection.setState(original)
  })

  it('checks actual Annex B support without asking for capture permission', async () => {
    const getUserMedia = vi.fn()
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    vi.stubGlobal('VideoFrame', class {})
    vi.stubGlobal('EncodedVideoChunk', class {})
    vi.stubGlobal('VideoDecoder', { isConfigSupported: () => ({ supported: true }) })
    vi.stubGlobal('VideoEncoder', { isConfigSupported: () => ({ supported: false }) })
    expect(await videoUnavailable()).toMatch(/H.264/)
    vi.stubGlobal('VideoEncoder', {
      isConfigSupported: (config: VideoEncoderConfig) => ({ supported: true, config }),
    })
    expect(await videoUnavailable()).toBe('')
    useConnection.setState({ baseUrl: 'http://remote.example', allowInsecureHttp: true })
    expect(await videoUnavailable()).toMatch(/HTTPS/)
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('authorizes the scoped socket first and sends no pictures while calling', () => {
    const { socket, video, encoder, closeFrame } = fixture()
    const url = new URL(socket.url)
    expect(url.protocol).toBe('wss:')
    expect(url.pathname).toBe('/gowa/call/video')
    expect(url.searchParams.get('device_id')).toBe('desk +1')
    expect(url.searchParams.get('call_id')).toBe('fake/id')
    expect(url.searchParams.get('authorization')).toBe(btoa('desk:p:ass'))
    expect(socket.url).not.toContain('one-time')
    socket.onopen?.()
    expect(socket.send.mock.calls).toEqual([['one-time']])
    socket.message('ready')
    vi.advanceTimersByTime(1000)
    expect(encoder.encode).not.toHaveBeenCalled()
    video.allowSend(true)
    vi.advanceTimersByTime(67)
    expect(encoder.configure).toHaveBeenCalledWith(
      expect.objectContaining({
        avc: { format: 'annexb' },
        framerate: 15,
        width: 640,
        height: 360,
        bitrate: 500000,
      }),
    )
    expect(encoder.encode.mock.calls[0][1]).toEqual({ keyFrame: true })
    expect(closeFrame).toHaveBeenCalledOnce()
    encoder.output(encoder.encode.mock.calls[0][0].timestamp, true)
    expect(socket.send.mock.calls[1][0]).toEqual(new Uint8Array([0, ...idrAU]))
    vi.advanceTimersByTime(67)
    expect(encoder.encode.mock.calls.at(-1)?.[1]).toEqual({ keyFrame: false })
    socket.message('keyframe')
    vi.advanceTimersByTime(67)
    expect(encoder.encode.mock.calls.at(-1)?.[1]).toEqual({ keyFrame: true })
    vi.advanceTimersByTime(1000)
    expect(encoder.encode.mock.calls.filter(([, opts]) => opts.keyFrame)).toHaveLength(3)
    video.close()
  })

  it('drops unsent camera images on mute and bounds the encoder and socket queues', () => {
    const { socket, video, camera, encoder, capture } = fixture()
    socket.message('ready')
    video.allowSend(true)
    vi.advanceTimersByTime(67)
    expect(capture.drawImage).toHaveBeenCalledOnce()
    video.enableCamera(false)
    expect(camera.enabled).toBe(false)
    encoder.output(encoder.encode.mock.calls[0][0].timestamp, true)
    expect(socket.send).not.toHaveBeenCalled()
    vi.advanceTimersByTime(67)
    expect(capture.drawImage).toHaveBeenCalledOnce()
    expect(capture.fillRect).toHaveBeenCalledTimes(2)
    expect(encoder.encode.mock.calls[1][1]).toEqual({ keyFrame: true })
    vi.advanceTimersByTime(1600)
    expect(encoder.encode).toHaveBeenCalledTimes(2)
    video.enableCamera(true)
    socket.bufferedAmount = 100_000
    vi.advanceTimersByTime(200)
    socket.bufferedAmount = 0
    encoder.encodeQueueSize = 2
    vi.advanceTimersByTime(200)
    expect(encoder.encode).toHaveBeenCalledTimes(2)
    encoder.encodeQueueSize = 0
    vi.advanceTimersByTime(67)
    expect(capture.drawImage).toHaveBeenCalledTimes(2)
    expect(encoder.encode.mock.calls.at(-1)?.[1]).toEqual({ keyFrame: true })
    video.close()
  })

  it('reassembles separate parameter sets, rotates by the frame timestamp and recovers at an IDR', () => {
    const f = fixture()
    const { socket, remote, picture } = f
    socket.message('ready')
    socket.message([4, ...idrAU])
    socket.message([0, ...idrAU, ...new Array(180 * 1024).fill(0)])
    socket.message([0, ...delta])
    expect(socket.send).toHaveBeenLastCalledWith('keyframe')
    socket.message([0, ...sps])
    socket.message([0, ...pps])
    expect(f.decoder).toBeUndefined()
    socket.message([1, ...idr])
    const first = f.decoder
    expect(first.decode.mock.calls[0][0]).toMatchObject({
      type: 'key',
      data: new Uint8Array(idrAU),
    })
    socket.message([2, ...delta])
    const close = vi.fn()
    first.init.output({
      timestamp: 0,
      displayWidth: 320,
      displayHeight: 180,
      close,
    } as unknown as VideoFrame)
    expect(remote.canvas).toEqual({ width: 180, height: 320 })
    expect(remote.rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(remote.drawImage).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(picture).toHaveBeenCalledWith(true)
    const requests = () => socket.send.mock.calls.filter(([message]) => message === 'keyframe')
    first.init.error(new DOMException('synthetic decode error'))
    socket.message([3, ...delta])
    expect(requests()).toHaveLength(1)
    vi.advanceTimersByTime(1000)
    socket.message([3, ...delta])
    expect(requests()).toHaveLength(2)
    expect(first.decode).toHaveBeenCalledTimes(2)
    socket.message([0, ...idr])
    expect(f.decoder).not.toBe(first)
    f.decoder.decodeQueueSize = 3
    const overloaded = f.decoder
    socket.message([0, ...delta])
    expect(overloaded.close).toHaveBeenCalledOnce()
    // A decoder may hold a full reorder buffer before its first output.
    socket.message([0, ...idr])
    const buffering = f.decoder
    for (let i = 0; i < 16; i++) socket.message([0, ...delta])
    expect(buffering.close).not.toHaveBeenCalled()
    socket.message([0, ...delta])
    expect(buffering.close).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(3000)
    expect(picture).toHaveBeenLastCalledWith(false)
    f.video.close()
  })

  it('closes camera, socket and codec on handshake timeout and ignores late events', () => {
    const { socket, camera, video, encoder, failure } = fixture()
    vi.advanceTimersByTime(10_000)
    socket.onopen?.()
    socket.message('ready')
    socket.onclose?.()
    video.close()
    expect(socket.send).not.toHaveBeenCalled()
    expect(socket.close).toHaveBeenCalledOnce()
    expect(camera.stop).toHaveBeenCalledOnce()
    expect(encoder.close).toHaveBeenCalledOnce()
    expect(failure).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not report normal remote hangup as a failed handshake', () => {
    const { socket, failure, camera } = fixture()
    socket.message('ready')
    socket.onclose?.()
    expect(failure).toHaveBeenCalledWith(undefined)
    expect(camera.stop).toHaveBeenCalledOnce()
  })
})
